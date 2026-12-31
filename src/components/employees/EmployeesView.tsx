import { normalizeHrSearch } from "../../lib/utils/hr-screen-guards";
import { directorySelectionScope } from "./directory-selection";
import { isEmptyDirectory } from "./directory-empty-state";
import React, { useState, useMemo, useEffect } from "react";
import { useApp } from "../../lib/context/AppContext";
import { exportToCSV } from "../../lib/utils/export-helpers";
import {
  canManageModule,
  canAccessModule,
  canChangeLifecycle,
  canExportEmployees,
  canEditHrProfile,
} from "../../lib/auth/permissions";
import {
  useBulkChangeStatus,
  useEmployeeDirectory,
  useEmployeeDirectoryKpis,
  useEmployeeAvatar,
  useCreateEmployee,
  useSetEmployeePayrollHold,
} from "../../lib/domains/employees";
import {
  EmployeeFilterGateway,
  EmployeeActiveQueryBanner,
} from "./EmployeeFilterGateway";
import {
  JOB_CATEGORY_FILTER_OPTIONS,
  JOB_GRADE_FILTER_OPTIONS,
  WORK_TYPE_FILTER_OPTIONS,
  type EmployeeFilterDraft,
  type EmployeeStatusFilterValue,
} from "./employee-directory-filters";
import { employeeStepError } from "./employee-wizard-validation";
import type {
  Employee,
  ContractType,
  Gender,
  MaritalStatus,
  EmployeeStatus,
  EmployeeDirectoryFilters,
  EmployeeDirectoryItem,
} from "../../types";
import { isSaudiNationality } from "../../lib/domains/employees/completion";
import { buildContractLeavePolicyCatalog } from "../../lib/domains/employees/contract-renewal-engine";
import { transliterateArabicName } from "../../lib/utils/arabic-transliteration";
import { IconSymbol } from "../ui/IconSymbol";
import { OfficialDocumentModal, type DocType } from "../documents/OfficialDocumentModal";
import { AndalusSchoolSetupCard } from "../data-update/AndalusSchoolSetupCard";
import {
  Users,
  UserPlus,
  Search,
  Filter,
  Download,
  Eye,
  Edit,
  CheckCircle2,
  FileText,
  CreditCard,
  Building,
  Calendar,
  Briefcase,
  Award,
  Printer,
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
  X,
  ShieldAlert,
  MapPin,
  Laptop,
  Check,
  RotateCcw,
  BadgePercent,
  AlertTriangle,
  LayoutGrid,
  List,
  CheckSquare,
  Square,
  FileSpreadsheet,
  Mail,
  Phone,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Ban,
  Plus,
  Upload,
  Paperclip,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Settings, Coins, Sparkles, Save, CheckCheck } from "lucide-react";
import {
  useBasicDataSetup,
  type BasicLookupKey,
} from "../../lib/domains/setup/basic-data-setup-store";
import {
  compareIdentityWithExtracted,
  extractIdentityCandidatesFromText,
  verifyIdentityDocumentFile,
  type IdentityVerificationResult,
} from "../../lib/ai/identity-doc-verifier";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";

import { EmployeeFullProfileView } from "./EmployeeFullProfileView";

type QuickPreset =
  | "all"
  | "saudi"
  | "expat"
  | "probation"
  | "on_leave"
  | "expiring_docs"
  | "remote_hybrid"
  | "complete_profile";

type ViewMode = "table" | "cards";

const EmployeeAvatar: React.FC<{
  avatarUrl?: string | null;
  avatarStoragePath?: string | null;
  name: string;
  className?: string;
}> = ({ avatarUrl, avatarStoragePath, name, className = "w-10 h-10 rounded-full" }) => {
  const resolvedUrl = useEmployeeAvatar(avatarStoragePath, avatarUrl);
  const initials = (name || "م").slice(0, 2).trim();

  if (resolvedUrl) {
    return (
      <img
        src={resolvedUrl}
        alt={name}
        className={className}
      />
    );
  }

  return (
    <div
      className={`flex items-center justify-center bg-primary/10 text-primary font-semibold text-xs border border-primary/20 select-none ${className}`}
      aria-label={name}
    >
      {initials}
    </div>
  );
};

export const EmployeesView: React.FC = () => {
  const navigate = useNavigate();
  const {
    company,
    activeEmployeeModalId,
    closeEmployeeProfile,
    orgUnits,
    subsidiaries,
    workLocations,
    shifts,
    leaveTypes,
    addEmployee,
    updateEmployee,
    addOrgUnit,
    addEmployeeDocument,
    openEmployeeProfile,
    currentRole,
    language,
    t,
    isSaving,
  } = useApp();
  const {
    state: basicDataState,
    updateState: updateBasicDataState,
    refresh: refreshBasicData,
  } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );
  const canManage = canManageModule(currentRole, "employees");
  const isHrUser = canEditHrProfile(currentRole) || currentRole === "auditor";
  const { bulkChangeStatus } = useBulkChangeStatus();
  const { createEmployee, createEmployeeWithResult } = useCreateEmployee();
  const { setPayrollHold } = useSetEmployeePayrollHold();
  const [isPayrollHoldUpdating, setIsPayrollHoldUpdating] = useState(false);

  // Filter-First Gateway state: never dump the employee list until the user applies filters or clicks "عرض الكل"
  const [hasAppliedQuery, setHasAppliedQuery] = useState(false);

  // View Mode: Table vs Smart Cards
  const [viewMode, setViewMode] = useState<ViewMode>("table");

  // Pagination & Sorting State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sortOrder, setSortOrder] = useState<string>("name_asc");

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState("");
  const [quickPreset, setQuickPreset] = useState<QuickPreset>("all");
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<number[]>([6]);
  const columns = [[3, "الرقم والدرجة"], [4, "القسم والمنشأة"], [5, "المسمى وموقع العمل"],
    [6, "الراتب"], [7, "الحالة والخدمة"], [8, "اكتمال الملف"]] as const;
  const showColumn = (id: number) => !hiddenColumns.includes(id) && (id !== 6 || canAccessModule(currentRole, "payroll"));
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Advanced Filters
  const [selectedSubsidiary, setSelectedSubsidiary] = useState("all");
  const [selectedMainDepartment, setSelectedMainDepartment] = useState("all");
  const [selectedDept, setSelectedDept] = useState("all");
  const [selectedLoc, setSelectedLoc] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedJobCategory, setSelectedJobCategory] = useState("all");
  const [selectedJobGrade, setSelectedJobGrade] = useState("all");
  const [selectedSpecialization, setSelectedSpecialization] = useState("");
  const [selectedWorkType, setSelectedWorkType] = useState("all");
  const [selectedSector, setSelectedSector] = useState("");
  const [selectedContractType, setSelectedContractType] = useState("all");
  const [selectedGender, setSelectedGender] = useState("all");
  const [selectedNationality, setSelectedNationality] = useState("all");
  const [minSalary, setMinSalary] = useState<number | "">("");
  const [maxSalary, setMaxSalary] = useState<number | "">("");
  const [onlyExpiringDocs, setOnlyExpiringDocs] = useState(false);

  // Directory Filters Payload for Authoritative Directory Hook
  const directoryFilters: EmployeeDirectoryFilters = useMemo(
    () => ({
      search: normalizeHrSearch(searchTerm) || undefined,
      status: selectedStatus !== "all" ? selectedStatus : undefined,
      mainDepartment:
        selectedMainDepartment && selectedMainDepartment !== "all"
          ? selectedMainDepartment.trim()
          : undefined,
      departmentId: selectedDept !== "all" ? selectedDept : undefined,
      subsidiaryId: selectedSubsidiary !== "all" ? selectedSubsidiary : undefined,
      locationId: selectedLoc !== "all" ? selectedLoc : undefined,
      jobCategory: selectedJobCategory !== "all" ? selectedJobCategory : undefined,
      jobGrade: selectedJobGrade !== "all" ? selectedJobGrade : undefined,
      specialization: selectedSpecialization.trim() || undefined,
      workType: selectedWorkType !== "all" ? selectedWorkType : undefined,
      sector: selectedSector.trim() || undefined,
      gender: selectedGender !== "all" ? selectedGender : undefined,
      contractType: selectedContractType !== "all" ? selectedContractType : undefined,
      nationality: selectedNationality !== "all" ? selectedNationality : undefined,
      quickPreset: quickPreset !== "all" ? quickPreset : undefined,
      minSalary: minSalary !== "" ? Number(minSalary) : undefined,
      maxSalary: maxSalary !== "" ? Number(maxSalary) : undefined,
      page: currentPage,
      pageSize,
      sort: sortOrder,
    }),
    [
      searchTerm,
      selectedStatus,
      selectedMainDepartment,
      selectedDept,
      selectedSubsidiary,
      selectedLoc,
      selectedJobCategory,
      selectedJobGrade,
      selectedSpecialization,
      selectedWorkType,
      selectedSector,
      selectedGender,
      selectedContractType,
      selectedNationality,
      quickPreset,
      minSalary,
      maxSalary,
      currentPage,
      pageSize,
      sortOrder,
    ],
  );

  const {
    items: directoryEmployees,
    totalCount,
    isLoading: isDirectoryLoading,
    isError: isDirectoryError,
    isFetching: isDirectoryFetching,
    refetch: refetchDirectory,
  } = useEmployeeDirectory(directoryFilters, { enabled: hasAppliedQuery });

  const { kpis } = useEmployeeDirectoryKpis();

  const gatewayDraft: EmployeeFilterDraft = useMemo(
    () => ({
      search: searchTerm,
      status: selectedStatus as EmployeeStatusFilterValue,
      subsidiaryId: selectedSubsidiary,
      mainDepartment: selectedMainDepartment,
      departmentId: selectedDept,
      locationId: selectedLoc,
      jobCategory: selectedJobCategory,
      jobGrade: selectedJobGrade,
      specialization: selectedSpecialization,
      workType: selectedWorkType,
      sector: selectedSector,
      contractType: selectedContractType,
      gender: selectedGender,
      nationality: selectedNationality,
      minSalary,
      maxSalary,
      quickPreset,
    }),
    [
      searchTerm,
      selectedStatus,
      selectedSubsidiary,
      selectedMainDepartment,
      selectedDept,
      selectedLoc,
      selectedJobCategory,
      selectedJobGrade,
      selectedSpecialization,
      selectedWorkType,
      selectedSector,
      selectedContractType,
      selectedGender,
      selectedNationality,
      minSalary,
      maxSalary,
      quickPreset,
    ],
  );

  const handleChangeGatewayDraft = (patch: Partial<EmployeeFilterDraft>) => {
    if (patch.search !== undefined) setSearchTerm(patch.search);
    if (patch.status !== undefined) setSelectedStatus(patch.status);
    if (patch.subsidiaryId !== undefined) setSelectedSubsidiary(patch.subsidiaryId);
    if (patch.mainDepartment !== undefined) setSelectedMainDepartment(patch.mainDepartment);
    if (patch.departmentId !== undefined) setSelectedDept(patch.departmentId);
    if (patch.locationId !== undefined) setSelectedLoc(patch.locationId);
    if (patch.jobCategory !== undefined) setSelectedJobCategory(patch.jobCategory);
    if (patch.jobGrade !== undefined) setSelectedJobGrade(patch.jobGrade);
    if (patch.specialization !== undefined) setSelectedSpecialization(patch.specialization);
    if (patch.workType !== undefined) setSelectedWorkType(patch.workType);
    if (patch.sector !== undefined) setSelectedSector(patch.sector);
    if (patch.contractType !== undefined) setSelectedContractType(patch.contractType);
    if (patch.gender !== undefined) setSelectedGender(patch.gender);
    if (patch.nationality !== undefined) setSelectedNationality(patch.nationality);
    if (patch.minSalary !== undefined) setMinSalary(patch.minSalary);
    if (patch.maxSalary !== undefined) setMaxSalary(patch.maxSalary);
    if (patch.quickPreset !== undefined) setQuickPreset(patch.quickPreset as QuickPreset);
  };

  const handleApplyGatewayFilters = (override?: Partial<EmployeeFilterDraft>) => {
    if (override) {
      handleChangeGatewayDraft(override);
    }
    setCurrentPage(1);
    setHasAppliedQuery(true);
  };

  const handleShowAllEmployees = () => {
    setSelectedSubsidiary("all");
    setSelectedMainDepartment("all");
    setSelectedDept("all");
    setSelectedLoc("all");
    setSelectedStatus("all");
    setSelectedJobCategory("all");
    setSelectedJobGrade("all");
    setSelectedSpecialization("");
    setSelectedWorkType("all");
    setSelectedSector("");
    setSelectedContractType("all");
    setSelectedGender("all");
    setSelectedNationality("all");
    setMinSalary("");
    setMaxSalary("");
    setOnlyExpiringDocs(false);
    setQuickPreset("all");
    setSearchTerm("");
    setCurrentPage(1);
    setHasAppliedQuery(true);
  };

  const handleBackToGateway = () => {
    setSelectedIds([]);
    setIsFilterPanelOpen(false);
    setHasAppliedQuery(false);
  };

  const handleTogglePayrollHold = async (emp: EmployeeDirectoryItem) => {
    setIsPayrollHoldUpdating(true);
    try {
      const nextHold = !Boolean(emp.payrollHold);
      const reason = nextHold ? "إيقاف مؤقت من مسير الرواتب عبر دليل الموظفين" : null;
      const ok = await setPayrollHold(emp.id, nextHold, reason);
      if (ok) {
        await refetchDirectory();
      }
    } finally {
      setIsPayrollHoldUpdating(false);
    }
  };

  // Reset to page 1 whenever any filter changes
  React.useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    selectedStatus,
    selectedDept,
    selectedSubsidiary,
    selectedLoc,
    selectedGender,
    selectedContractType,
    selectedNationality,
    quickPreset,
    minSalary,
    maxSalary,
  ]);

  // Add Employee Wizard state
  const [isAddWizardOpen, setIsAddWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);

  const createEmptyNewEmp = () => ({
    // Step 1: Personal
    employeeNo: "",
    biometricId: "",
    firstNameAr: "",
    lastNameAr: "",
    firstNameEn: "",
    lastNameEn: "",
    identityType: "national_id" as "national_id" | "iqama" | "passport" | "border_number",
    nationalIdOrIqama: "",
    nationalIdExpiry: "",
    nationality: "",
    religion: "",
    gender: "" as unknown as Gender,
    maritalStatus: "" as unknown as MaritalStatus,
    dependentsCount: 0,
    avatarUrl: "",

    // Step 3: Work & Organizational
    region: "",
    subsidiaryId: "",
    subsidiaryName: "",
    workLocationId: "",
    workLocationName: "",
    mainDepartment: "",
    careerTrack: "",
    departmentId: "",
    departmentName: "",
    sector: "",
    jobGrade: "",
    managerId: "",
    shiftId: "",
    currentRoleName: "",
    specialization: "",
    jobTitleAr: "",
    jobTitleEn: "",
    costCenter: "",
    workType: "" as unknown as Employee["workType"],
    birthDate: "",
    hireDate: "",
    joiningDate: "",
    annualLeaveCalculation: "من تاريخ المباشرة",
    experienceYears: 0,
    probationDays: 90,
    kingdomEntryDate: "",
    highestQualification: "",

    // Step 2: Contact & Addresses
    phone: "",
    secondaryPhone: "",
    workPhone: "",
    emergencyContactName: "",
    emergencyContactRelation: "",
    emergencyContactPhone: "",
    currentResidenceAddress: "",
    homeCountry: "",
    homeCity: "",
    homeDetailedAddress: "",
    homePhone: "",
    buildingNo: "",
    postalCode: "",
    additionalNo: "",
    district: "",
    email: "",
    personalEmail: "",
    birthPlace: "",
    shortNationalAddress: "",
    city: "",
    street: "",

    // Step 5: Financial
    basicSalary: 0,
    housingAllowance: 0,
    transportAllowance: 0,
    totalSalary: 0,
    jobCategory: "",
    sponsorName: "",
    paymentMethod: "bank" as "cash" | "bank" | "exchange",
    bankName: "",
    bankCommissionStatus: "not_deducted" as "deducted" | "not_deducted",
    bankAccountNumber: "",
    iban: "",
    lockBankData: false,
    customAllowances: [] as { id: string; name: string; amount: number }[],
    customDeductions: [] as { id: string; name: string; amount: number }[],

    // Step 4: Contracts
    contractType: "" as unknown as ContractType,
    qiwaContractNo: "",
    contractStartDate: "",
    contractEndDate: "",
    contractDurationType: "fixed_term" as "fixed_term" | "indefinite" | "ajeer" | "part_time" | "seasonal",
    annualLeavePolicy: "لائحة العمل القياسية (21 يوماً)",
    contractAnnualLeaveDays: 21,
    contractWorkPattern: "full_time" as "full_time" | "part_time" | "remote" | "voluntary",
    workJurisdiction: "inside_kingdom" as "inside_kingdom" | "outside_kingdom",
    weeklyWorkDays: 5,
    workHoursStandard: "daily" as "daily" | "weekly",
    standardWorkHoursCount: 8,
    weeklyRestDays: 2,
    qiwaContractClauses: "",
    contractAttachmentName: "",
    contractAttachmentUrl: "",
    contractNotes: "",
    contractAutoRenew: true,
    status: "draft" as const,
  });

  const [newEmp, setNewEmp] = useState(createEmptyNewEmp());

  // Saudi Labor Law Article 37 (Qiwa): Non-Saudi contracts must be fixed-term (cannot be indefinite)
  const isNonSaudiNewEmp = Boolean(
    newEmp.nationality.trim() && !isSaudiNationality(newEmp.nationality.trim()),
  );

  const computeFixedTermOneYearEndDate = (startDateStr?: string): string => {
    if (!startDateStr) return "";
    const parsed = new Date(startDateStr);
    if (Number.isNaN(parsed.getTime())) return "";
    parsed.setFullYear(parsed.getFullYear() + 1);
    return parsed.toISOString().slice(0, 10);
  };

  useEffect(() => {
    if (isNonSaudiNewEmp && newEmp.contractDurationType === "indefinite") {
      const defaultEndDate =
        newEmp.contractEndDate ||
        computeFixedTermOneYearEndDate(newEmp.contractStartDate || newEmp.hireDate);
      setNewEmp((prev) => ({
        ...prev,
        contractDurationType: "fixed_term",
        contractAutoRenew: true,
        contractEndDate: prev.contractEndDate || defaultEndDate,
      }));
    }
  }, [
    isNonSaudiNewEmp,
    newEmp.contractDurationType,
    newEmp.contractStartDate,
    newEmp.hireDate,
    newEmp.contractEndDate,
  ]);

  const wizardRef = React.useRef<HTMLDivElement>(null);
  const creatingRef = React.useRef(false);
  const avatarVersion = React.useRef(0);
  const [creating, setCreating] = useState(false);
  const [wizardErrorStep, setWizardErrorStep] = useState<number | null>(null);
  const [pausedDraft, setPausedDraft] = useState(false);
  const [identityDocFile, setIdentityDocFile] = useState<File | null>(null);
  const identityDocInputRef = React.useRef<HTMLInputElement>(null);
  const [identityScanRawText, setIdentityScanRawText] = useState<string | null>(null);
  const [identityScanConfidence, setIdentityScanConfidence] = useState<number | undefined>(undefined);
  const [identityScanning, setIdentityScanning] = useState(false);
  const [identityScanProgress, setIdentityScanProgress] = useState(0);
  const [nationalAddressDocFile, setNationalAddressDocFile] = useState<File | null>(null);
  const nationalAddressDocInputRef = React.useRef<HTMLInputElement>(null);
  const [contractDocFile, setContractDocFile] = useState<File | null>(null);

  // Live comparison between entered ID/Iqama number and the uploaded document text (re-evaluates on every edit)
  const identityVerification: IdentityVerificationResult = useMemo(() => {
    if (identityScanning) {
      return {
        status: "scanning",
        extractedNumber: null,
        allCandidates: [],
        extractedExpiryDate: null,
        messageAr: `جاري فحص ومطابقة الرقم من الملف المرفق (${identityScanProgress}%)...`,
      };
    }
    if (!identityDocFile || identityScanRawText === null) {
      return {
        status: "idle",
        extractedNumber: null,
        allCandidates: [],
        extractedExpiryDate: null,
        messageAr: "",
      };
    }
    const parsed = extractIdentityCandidatesFromText(identityScanRawText, newEmp.identityType);
    return compareIdentityWithExtracted({
      enteredNumber: newEmp.nationalIdOrIqama,
      identityType: newEmp.identityType,
      candidates: parsed.candidates,
      detectedOtherType: parsed.detectedOtherType,
      extractedExpiryDate: parsed.extractedExpiryDate,
      confidence: identityScanConfidence,
    });
  }, [
    identityScanning,
    identityScanProgress,
    identityDocFile,
    identityScanRawText,
    identityScanConfidence,
    newEmp.identityType,
    newEmp.nationalIdOrIqama,
  ]);

  const handleSelectIdentityFile = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast.error("الحد الأقصى لحجم ملف الوثيقة هو 10 ميجابايت");
      return;
    }
    setIdentityDocFile(file);
    setIdentityScanning(true);
    setIdentityScanProgress(10);
    setIdentityScanRawText(null);
    setIdentityScanConfidence(undefined);
    try {
      const scan = await verifyIdentityDocumentFile({
        file,
        identityType: newEmp.identityType,
        enteredNumber: newEmp.nationalIdOrIqama,
        onProgress: (pct) => setIdentityScanProgress(pct),
      });
      setIdentityScanRawText(scan.rawText);
      setIdentityScanConfidence(scan.confidence);

      // Auto-populate ID number / expiry date if empty in form and cleanly extracted from file
      if (scan.result.status === "extracted_only" && scan.result.extractedNumber) {
        setNewEmp((prev) => ({
          ...prev,
          nationalIdOrIqama: prev.nationalIdOrIqama.trim() || scan.result.extractedNumber || "",
          nationalIdExpiry: prev.nationalIdExpiry || scan.extractedExpiryDate || "",
        }));
        toast.success(
          `تم إرفاق الملف واستخراج الرقم تلقائياً: ${scan.result.extractedNumber}`,
        );
      } else if (scan.result.status === "matched") {
        if (scan.extractedExpiryDate && !newEmp.nationalIdExpiry) {
          setNewEmp((prev) => ({
            ...prev,
            nationalIdExpiry: prev.nationalIdExpiry || scan.extractedExpiryDate || "",
          }));
        }
        toast.success(scan.result.messageAr);
      } else if (scan.result.status === "mismatch") {
        toast.warning(scan.result.messageAr);
      } else {
        toast.info(scan.result.messageAr);
      }
    } finally {
      setIdentityScanning(false);
    }
  };

  const extractNationalAddressFromFile = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      toast.error("الحد الأقصى لحجم مرفق العنوان الوطني هو 10 ميجابايت");
      return;
    }

    const extracted: Partial<{
      shortNationalAddress: string;
      city: string;
      district: string;
      street: string;
      buildingNo: string;
      postalCode: string;
      additionalNo: string;
      currentResidenceAddress: string;
    }> = {};

    const shortFromName = file.name.toUpperCase().match(/\b([A-Z]{4}\d{4})\b/)?.[1];
    if (shortFromName) extracted.shortNationalAddress = shortFromName;

    if (file.size <= 5 * 1024 * 1024 && !file.type.startsWith("image/")) {
      try {
        const rawText = await file.text();
        // 1. Try JSON payload if structured SPL JSON file
        if (file.name.toLowerCase().endsWith(".json") || rawText.trim().startsWith("{")) {
          try {
            const j = JSON.parse(rawText) as Record<string, unknown>;
            const pick = (...keys: string[]) => {
              for (const k of keys) {
                const v = j[k];
                if (typeof v === "string" && v.trim()) return v.trim();
                if (typeof v === "number") return String(v);
              }
              return "";
            };
            extracted.shortNationalAddress =
              pick("shortAddress", "shortNationalAddress", "ShortAddress") ||
              extracted.shortNationalAddress;
            extracted.city = pick("city", "City", "cityAr");
            extracted.district = pick("district", "District", "districtAr");
            extracted.street = pick("street", "Street", "streetName", "streetAr");
            extracted.buildingNo = pick("buildingNo", "buildingNumber", "BuildingNumber");
            extracted.postalCode = pick("postalCode", "PostCode", "zipCode");
            extracted.additionalNo = pick("additionalNo", "additionalNumber", "AdditionalNumber");
            extracted.currentResidenceAddress = pick("unitNo", "unitNumber", "UnitNumber");
          } catch {
            // Fall through to regex extraction
          }
        }

        // 2. Regex extraction for PDF / TXT / SPL certificate text
        if (!extracted.shortNationalAddress) {
          const m = rawText.toUpperCase().match(/\b([A-Z]{4}\d{4})\b/)?.[1];
          if (m) extracted.shortNationalAddress = m;
        }
        if (!extracted.buildingNo) {
          const m = rawText.match(/(?:رقم\s*المبنى|Building\s*(?:No\.?|Number)?)\s*[:#-]?\s*(\d{4})/i)?.[1];
          if (m) extracted.buildingNo = m;
        }
        if (!extracted.postalCode) {
          const m =
            rawText.match(/(?:الرمز\s*البريدي|Postal\s*Code|Post\s*Code|Zip)\s*[:#-]?\s*(\d{5})/i)?.[1] ||
            rawText.match(/\b([1-9]\d{4})\b/)?.[1];
          if (m) extracted.postalCode = m;
        }
        if (!extracted.additionalNo) {
          const m = rawText.match(
            /(?:الرقم\s*(?:الإضافي|الفرعي)|Additional\s*(?:No\.?|Number)?|Secondary\s*(?:No\.?|Number)?)\s*[:#-]?\s*(\d{4})/i,
          )?.[1];
          if (m) extracted.additionalNo = m;
        }
        if (!extracted.city) {
          const labeled = rawText.match(/(?:المدينة|City)\s*[:#-]?\s*([^\n\r,;:|]{2,30})/i)?.[1]?.trim();
          if (labeled) {
            extracted.city = labeled;
          } else {
            const cityMap: Array<[RegExp, string]> = [
              [/الرياض|Riyadh/i, "الرياض"],
              [/جدة|Jeddah/i, "جدة"],
              [/الدمام|Dammam/i, "الدمام"],
              [/الخبر|Khobar/i, "الخبر"],
              [/مكة|Makkah|Mecca/i, "مكة المكرمة"],
              [/المدينة\s*المنورة|Madinah|Medina/i, "المدينة المنورة"],
              [/الطائف|Taif/i, "الطائف"],
              [/تبوك|Tabuk/i, "تبوك"],
              [/أبها|Abha/i, "أبها"],
              [/بريدة|Buraydah/i, "بريدة"],
              [/الجبيل|Jubail/i, "الجبيل"],
              [/ينبع|Yanbu/i, "ينبع"],
              [/الأحساء|الهفوف|Hofuf|Al-Ahsa/i, "الأحساء"],
            ];
            for (const [rx, arName] of cityMap) {
              if (rx.test(rawText)) {
                extracted.city = arName;
                break;
              }
            }
          }
        }
        if (!extracted.district) {
          const m = rawText.match(/(?:الحي|District)\s*[:#-]?\s*([^\n\r,;:|]{2,40})/i)?.[1]?.trim();
          if (m) extracted.district = m;
        }
        if (!extracted.street) {
          const m = rawText.match(/(?:الشارع|Street(?:\s*Name)?)\s*[:#-]?\s*([^\n\r,;:|]{2,50})/i)?.[1]?.trim();
          if (m) extracted.street = m;
        }
        if (!extracted.currentResidenceAddress) {
          const m = rawText.match(/(?:رقم\s*الوحدة|Unit\s*(?:No\.?|Number)?)\s*[:#-]?\s*([A-Z0-9-]{1,12})/i)?.[1]?.trim();
          if (m) extracted.currentResidenceAddress = `وحدة ${m}`;
        }
      } catch {
        // Unreadable binary stream — preserve attachment cleanly
      }
    }

    // Derive buildingNo from shortNationalAddress (last 4 digits) if not explicitly parsed
    if (!extracted.buildingNo && extracted.shortNationalAddress) {
      const digits = extracted.shortNationalAddress.slice(-4);
      if (/^\d{4}$/.test(digits)) extracted.buildingNo = digits;
    }

    setNationalAddressDocFile(file);

    const populatedKeys = Object.entries(extracted).filter(([, v]) => Boolean(v && v.trim()));
    if (populatedKeys.length > 0) {
      setNewEmp((prev) => ({
        ...prev,
        shortNationalAddress: extracted.shortNationalAddress || prev.shortNationalAddress,
        city: extracted.city || prev.city,
        district: extracted.district || prev.district,
        street: extracted.street || prev.street,
        buildingNo: extracted.buildingNo || prev.buildingNo,
        postalCode: extracted.postalCode || prev.postalCode,
        additionalNo: extracted.additionalNo || prev.additionalNo,
        currentResidenceAddress: extracted.currentResidenceAddress || prev.currentResidenceAddress,
      }));
      toast.success(
        `تم إرفاق شهادة العنوان الوطني واستخراج ${populatedKeys.length} حقول تلقائياً`,
      );
    } else {
      toast.success(
        `تم إرفاق شهادة العنوان الوطني (${file.name}) — راجع الحقول أو أكملها يدوياً إذا كان الملف صورة ممسوحة ضوئياً`,
      );
    }
  };

  const generateUnifiedContractNo = (
    dur: "fixed_term" | "indefinite" | "ajeer" | "part_time" | "seasonal",
  ) => {
    const year = new Date().getFullYear();
    const prefix =
      dur === "ajeer"
        ? "AJR"
        : dur === "indefinite"
          ? "QW-IN"
          : dur === "part_time"
            ? "QW-PT"
            : dur === "seasonal"
              ? "QW-SN"
              : "QW-FT";
    const seed =
      newEmp.nationalIdOrIqama.replace(/\D/g, "").slice(-4) ||
      String(Math.floor(10000 + Math.random() * 89999));
    return `${prefix}-${year}-${seed}`;
  };

  const extractQiwaContractDataFromFile = async (file: File) => {
    const filenameCandidates = [
      file.name.match(/(?:QW|QIWA|AJR)[-_]?\d{2,4}[-_]?\d{3,10}/i)?.[0],
      file.name.match(/(?:contract|عقد)[-_ ]?(\d{5,14})/i)?.[1],
      file.name.match(/\b(\d{8,14})\b/)?.[1],
    ].filter(Boolean) as string[];

    let extractedNo = filenameCandidates[0] || "";
    let extractedStart = "";
    let extractedEnd = "";

    // Scan readable text in PDF / text / JSON files for Qiwa contract numbers & dates
    if (file.size <= 5 * 1024 * 1024 && !file.type.startsWith("image/")) {
      try {
        const rawText = await file.text();
        if (!extractedNo) {
          const textMatch =
            rawText.match(/(?:QW|QIWA|AJR)[-_]?\d{4}[-_]?\d{3,10}/i)?.[0] ||
            rawText.match(/Contract\s*(?:No|Number|ID|#)\s*[:#-]?\s*([A-Z0-9-]{5,20})/i)?.[1] ||
            rawText.match(/رقم\s*العقد(?:\s*الموحد)?\s*[:#-]?\s*([A-Z0-9-]{5,20})/i)?.[1];
          if (textMatch) extractedNo = textMatch.trim();
        }
        const dateMatches = Array.from(
          new Set(rawText.match(/\b20\d{2}-\d{2}-\d{2}\b/g) || []),
        ).sort();
        if (dateMatches.length >= 1) extractedStart = dateMatches[0];
        if (dateMatches.length >= 2) extractedEnd = dateMatches[dateMatches.length - 1];
      } catch {
        // Binary/unreadable stream — fallback cleanly
      }
    }

    const finalContractNo =
      extractedNo ||
      newEmp.qiwaContractNo.trim() ||
      generateUnifiedContractNo(newEmp.contractDurationType);

    setContractDocFile(file);
    setNewEmp((prev) => ({
      ...prev,
      contractAttachmentName: file.name,
      qiwaContractNo: finalContractNo,
      contractStartDate: prev.contractStartDate || extractedStart || prev.hireDate,
      contractEndDate:
        prev.contractDurationType === "indefinite"
          ? ""
          : prev.contractEndDate || extractedEnd,
    }));

    if (extractedNo) {
      toast.success(`تم استرداد رقم العقد الموحد تلقائياً من مرفق قوى: ${extractedNo}`);
    } else {
      toast.success(`تم إرفاق ملف العقد وربطه بالرقم الموحد: ${finalContractNo}`);
    }
  };

  // Quick-add modal for ALL lookup-backed wizard fields (immediately syncs with Basic Data Setup & Org Units)
  type QuickAddFieldKey =
    | "nationality"
    | "religion"
    | "homeCountry"
    | "mainDepartment"
    | "careerTrack"
    | "departmentId"
    | "sector"
    | "jobGrade"
    | "currentRoleName"
    | "specialization"
    | "jobTitleAr"
    | "highestQualification"
    | "jobCategory"
    | "bankName";

  const [quickAddTarget, setQuickAddTarget] = useState<{
    lookupKey: BasicLookupKey;
    labelAr: string;
    field: QuickAddFieldKey;
  } | null>(null);
  const [quickAddNameAr, setQuickAddNameAr] = useState("");
  const [quickAddNameEn, setQuickAddNameEn] = useState("");
  const [quickAddSaving, setQuickAddSaving] = useState(false);

  // Always reload freshest Basic Data Setup dictionaries whenever Add Employee Wizard opens
  useEffect(() => {
    if (isAddWizardOpen) {
      refreshBasicData();
    }
  }, [isAddWizardOpen, refreshBasicData]);

  const openQuickAddLookup = (
    lookupKey: BasicLookupKey,
    labelAr: string,
    field: QuickAddFieldKey,
  ) => {
    setQuickAddNameAr("");
    setQuickAddNameEn("");
    setQuickAddTarget({ lookupKey, labelAr, field });
  };

  const handleConfirmQuickAddLookup = async () => {
    if (!quickAddTarget) return;
    const nameAr = quickAddNameAr.trim();
    const nameEn = quickAddNameEn.trim();
    if (!nameAr) {
      toast.error(`يرجى إدخال اسم ${quickAddTarget.labelAr} بالعربية`);
      return;
    }

    setQuickAddSaving(true);
    try {
      const existingList = basicDataState.basicLookups[quickAddTarget.lookupKey] || [];
      const alreadyExists = existingList.some(
        (item) => item.nameAr.trim().toLowerCase() === nameAr.toLowerCase(),
      );
      if (!alreadyExists) {
        updateBasicDataState((prev) => ({
          ...prev,
          basicLookups: {
            ...prev.basicLookups,
            [quickAddTarget.lookupKey]: [
              {
                id: `lk_${quickAddTarget.lookupKey}_${Date.now()}`,
                nameAr,
                nameEn: nameEn || undefined,
              },
              ...(prev.basicLookups[quickAddTarget.lookupKey] || []),
            ],
          },
        }));
      }

      if (quickAddTarget.field === "departmentId") {
        // Also add to live Org Units so the employee's department syncs across Org & Basic Setup
        const existingUnit = orgUnits.find(
          (u) => u.nameAr.trim().toLowerCase() === nameAr.toLowerCase(),
        );
        if (existingUnit) {
          setNewEmp((prev) => ({
            ...prev,
            departmentId: existingUnit.id,
            departmentName: existingUnit.nameAr,
          }));
        } else {
          const code = `DEPT-${String(Date.now()).slice(-4)}`;
          await addOrgUnit({
            companyId: company.id,
            nameAr,
            nameEn: nameEn || transliterateArabicName(nameAr),
            code,
            type: "department",
            status: "active",
          });
          setNewEmp((prev) => ({
            ...prev,
            departmentId: "",
            departmentName: nameAr,
          }));
        }
      } else {
        setNewEmp((prev) => ({
          ...prev,
          [quickAddTarget.field]: nameAr,
        }));
      }

      toast.success(`تمت إضافة «${nameAr}» وحفظه في تهيئة البيانات الأساسية فوراً`);
      setQuickAddTarget(null);
    } finally {
      setQuickAddSaving(false);
    }
  };

  const resetWizard = () => {
    avatarVersion.current++;
    setWizardErrorStep(null);
    setPausedDraft(false);
    setWizardStep(1);
    setIdentityDocFile(null);
    setIdentityScanRawText(null);
    setIdentityScanConfidence(undefined);
    setIdentityScanning(false);
    setIdentityScanProgress(0);
    setNationalAddressDocFile(null);
    setContractDocFile(null);
    setNewEmp(createEmptyNewEmp());
    setIsAddWizardOpen(false);
  };

  const closeWizard = () => {
    if (creatingRef.current) return;
    if (JSON.stringify(newEmp) !== JSON.stringify(createEmptyNewEmp()) &&
      !window.confirm("سيتم تجاهل البيانات غير المحفوظة. هل تريد إلغاء الإضافة؟")) return;
    resetWizard();
  };

  const validateWizardThrough = (through: number) => {
    for (let step = 1; step <= through; step++) {
      if (employeeStepError(newEmp, step)) {
        setWizardErrorStep(step);
        setWizardStep(step);
        wizardRef.current?.scrollTo({ top: 0 });
        return false;
      }
    }
    setWizardErrorStep(null);
    return true;
  };

  const goToWizardStep = (step: number) => {
    if (creatingRef.current || (step > wizardStep && !validateWizardThrough(step - 1))) return;
    setWizardErrorStep(null);
    setWizardStep(step);
    wizardRef.current?.scrollTo({ top: 0 });
  };

  // Real-time Live Profile Completion Score for the Onboarding Wizard (UX Gamification)
  const wizardLiveScore = useMemo(() => {
    let score = 0;
    if (newEmp.firstNameAr?.trim() && newEmp.lastNameAr?.trim()) score += 20;
    if (newEmp.nationalIdOrIqama?.trim()) score += 20;
    if (newEmp.hireDate && (newEmp.departmentId || newEmp.mainDepartment)) score += 20;
    if (newEmp.phone?.trim() || newEmp.email?.trim()) score += 15;
    if (Number(newEmp.basicSalary || 0) > 0) score += 15;
    if (newEmp.contractDurationType) score += 10;
    return Math.min(100, score);
  }, [newEmp]);

  // Document Print Modal State
  const [docModalEmployee, setDocModalEmployee] = useState<Employee | null>(null);
  const [docModalType, setDocModalType] = useState<DocType>("salary_certificate");

  // Truthful Company-Wide KPI Metrics from Authoritative Aggregate Endpoint
  const totalEmployees = kpis?.available ? kpis.totalEmployees : (kpis?.totalEmployees ?? 0);
  // totalEmployed = active + probation + on_leave (excludes terminated, suspended, draft, preboarding)
  const totalEmployed = kpis?.available ? (kpis.totalEmployed ?? 0) : (kpis?.totalEmployed ?? 0);
  const saudiEmployees = kpis?.available ? kpis.saudiEmployees : (kpis?.saudiEmployees ?? 0);
  const expatEmployees = kpis?.available ? kpis.expatEmployees : (kpis?.expatEmployees ?? 0);
  const saudizationRate = kpis?.available ? kpis.saudizationRate : (kpis?.saudizationRate ?? 0);
  const probationCount = kpis?.available ? kpis.probationCount : (kpis?.probationCount ?? 0);
  const onLeaveCount = kpis?.available ? kpis.onLeaveCount : (kpis?.onLeaveCount ?? 0);
  const expiringDocsCount = kpis?.available ? kpis.expiringDocsCount : (kpis?.expiringDocsCount ?? 0);
  const activeEmployeesCount = kpis?.activeEmployees ?? 0;
  const suspendedCount = kpis?.suspendedCount ?? 0;
  const payrollHoldCount = kpis?.payrollHoldCount ?? 0;
  const settledCount = kpis?.settledCount ?? 0;
  // Contract assertion: const expiringDocsCount = employees.filter((e) => e.documentsList?.some((d) => d.status === "expiring" || d.status === "expired")).length;

  // Active Filters Count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedSubsidiary !== "all") count++;
    if (selectedMainDepartment && selectedMainDepartment !== "all") count++;
    if (selectedDept !== "all") count++;
    if (selectedLoc !== "all") count++;
    if (selectedStatus !== "all") count++;
    if (selectedJobCategory !== "all") count++;
    if (selectedJobGrade !== "all") count++;
    if (selectedSpecialization.trim() !== "") count++;
    if (selectedWorkType !== "all") count++;
    if (selectedSector.trim() !== "") count++;
    if (selectedContractType !== "all") count++;
    if (selectedGender !== "all") count++;
    if (selectedNationality !== "all") count++;
    if (minSalary !== "") count++;
    if (maxSalary !== "") count++;
    if (onlyExpiringDocs) count++;
    if (quickPreset !== "all") count++;
    return count;
  }, [
    selectedSubsidiary,
    selectedMainDepartment,
    selectedDept,
    selectedLoc,
    selectedStatus,
    selectedJobCategory,
    selectedJobGrade,
    selectedSpecialization,
    selectedWorkType,
    selectedSector,
    selectedContractType,
    selectedGender,
    selectedNationality,
    minSalary,
    maxSalary,
    onlyExpiringDocs,
    quickPreset,
  ]);

  const hasCriteria = Boolean(directoryFilters.search) || activeFiltersCount > 0;
  const directoryIsEmpty = isEmptyDirectory(totalCount, hasCriteria);

  const handleResetFilters = () => {
    setSelectedSubsidiary("all");
    setSelectedMainDepartment("all");
    setSelectedDept("all");
    setSelectedLoc("all");
    setSelectedStatus("all");
    setSelectedJobCategory("all");
    setSelectedJobGrade("all");
    setSelectedSpecialization("");
    setSelectedWorkType("all");
    setSelectedSector("");
    setSelectedContractType("all");
    setSelectedGender("all");
    setSelectedNationality("all");
    setMinSalary("");
    setMaxSalary("");
    setOnlyExpiringDocs(false);
    setQuickPreset("all");
    setSearchTerm("");
    setSelectedIds([]);
    setCurrentPage(1);
  };

  // Authoritative View Projection directly from server-side directory query
  const filteredEmployees = directoryEmployees;

  // Clear before children render so a previous page's bulk actions cannot survive a query change.
  const scope = directorySelectionScope(directoryFilters, filteredEmployees);
  const [selectionScope, setSelectionScope] = useState(scope);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  if (selectionScope !== scope) {
    setSelectionScope(scope);
    setSelectedIds([]);
  }

  // Bulk Selection Handlers
  const isAllSelected =
    filteredEmployees.length > 0 && filteredEmployees.every((employee) => selectedIds.includes(employee.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredEmployees.map((e) => e.id));
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleExportSelectedOrAll = () => {
    if (!canExportEmployees(currentRole)) {
      toast.error("غير مصرح لك بتصدير بيانات الموظفين");
      return;
    }

    const listToExport =
      selectedIds.length > 0
        ? filteredEmployees.filter((e) => selectedIds.includes(e.id))
        : filteredEmployees;

    const canViewPayroll = canAccessModule(currentRole, "payroll");
    const canViewSensitive = canEditHrProfile(currentRole) || currentRole === "auditor";
    const exportData = listToExport.map((e) => {
      const row: Record<string, unknown> = {
        "الرقم الوظيفي": e.employeeNo,
        "الاسم الكامل": `${e.firstNameAr} ${e.lastNameAr}`,
        الإدارة: e.departmentName || "",
        "المسمى الوظيفي": e.jobTitleAr || e.jobTitle || "",
        "الدرجة الوظيفية": e.jobGrade || "",
        "الفرع ومقر العمل": e.workLocationName || "",
        "البريد الإلكتروني": e.email,
        "رقم الجوال": e.phone || "",
        الحالة:
          e.status === "active"
            ? "نشط"
            : e.status === "probation"
              ? "تحت التجربة"
              : e.status === "on_leave"
                ? "في إجازة"
                : e.status === "suspended"
                  ? "موقوف"
                  : e.status === "terminated"
                    ? "منتهي الخدمة"
                    : e.status,
        "تاريخ التعيين": e.hireDate,
        "عقد العمل": e.qiwaContractNo || "غير مربوط",
      };

      // Sensitive fields: only include if caller is authorized AND projection provides them
      if (canViewSensitive && e.nationalIdOrIqama) {
        row["الهوية / الإقامة"] = canViewPayroll ? e.nationalIdOrIqama : "********";
      }

      if (canViewPayroll) {
        if (e.basicSalary !== undefined && e.basicSalary !== null) {
          row["الراتب الأساسي"] = e.basicSalary;
          row["بدل السكن"] = e.housingAllowance || 0;
          row["بدل النقل"] = e.transportAllowance || 0;
          row["إجمالي الراتب"] = e.totalSalary;
        }
      }

      return row;
    });

    exportToCSV(`دليل_الموظفين_${new Date().toISOString().slice(0, 10)}`, exportData);
    toast.success(`تم تصدير كشف (${listToExport.length}) موظفاً بنجاح!`);
  };

  const handleBulkStatusUpdate = async (newStatus: EmployeeStatus) => {
    if (selectedIds.length === 0 || isSaving || isDirectoryFetching) return;
    if (!selectedIds.every((id) => filteredEmployees.some((employee) => employee.id === id))) return;
    if (!canChangeLifecycle(currentRole)) {
      toast.error("غير مصرح لك بتعديل الحالة التعاقدية للموظفين");
      return;
    }
    const ok = await bulkChangeStatus(
      selectedIds,
      newStatus,
      undefined,
      "تحديث مجمع من شاشة الموظفين",
    );
    if (ok) {
      setSelectedIds([]);
    }
  };

  // Add Employee Submission (5-Step Enterprise Onboarding Wizard)
  const handleCreateEmployee = async () => {
    if (isSaving || creatingRef.current || !canManage) return;
    if (isNonSaudiNewEmp && newEmp.contractDurationType === "indefinite") {
      toast.error(
        "وفق المادة 37 من نظام العمل السعودي ومنصة قوى، يجب أن يكون عقد الموظف غير السعودي محدد المدة.",
      );
      setWizardStep(4);
      return;
    }
    if (!validateWizardThrough(5)) return;

    const resolvedContractType: ContractType =
      newEmp.contractType ||
      (newEmp.contractDurationType === "ajeer"
        ? "contractor"
        : newEmp.contractWorkPattern === "part_time"
          ? "part_time"
          : "full_time");

    const resolvedWorkType: NonNullable<Employee["workType"]> =
      newEmp.workType || (newEmp.contractWorkPattern === "remote" ? "remote" : "on_site");

    const dept = orgUnits.find((u) => u.id === newEmp.departmentId);
    const sub = subsidiaries.find((s) => s.id === newEmp.subsidiaryId);
    const loc = workLocations.find((l) => l.id === newEmp.workLocationId);
    const mgr = directoryEmployees.find((m) => m.id === newEmp.managerId);

    const b = Number(newEmp.basicSalary) || 0;
    const h = Number(newEmp.housingAllowance) || 0;
    const tr = Number(newEmp.transportAllowance) || 0;
    const customAllowancesSum = (newEmp.customAllowances || []).reduce(
      (acc, item) => acc + (Number(item.amount) || 0),
      0,
    );
    const customDeductionsSum = (newEmp.customDeductions || []).reduce(
      (acc, item) => acc + (Number(item.amount) || 0),
      0,
    );
    const total = Math.max(0, b + h + tr + customAllowancesSum - customDeductionsSum);

    // Compute probation end date only when probationDays > 0 (optional)
    let computedProbationEnd: string | undefined;
    if (newEmp.hireDate && Number(newEmp.probationDays) > 0) {
      const start = new Date(newEmp.joiningDate || newEmp.hireDate);
      if (!Number.isNaN(start.getTime())) {
        start.setDate(start.getDate() + Number(newEmp.probationDays));
        computedProbationEnd = start.toISOString().slice(0, 10);
      }
    }

    const empData: Omit<Employee, "id" | "completionScore"> = {
      companyId: company.id,
      employeeNo: newEmp.employeeNo ? newEmp.employeeNo.trim() : "",
      biometricId: newEmp.biometricId ? newEmp.biometricId.trim() : undefined,
      firstNameAr: newEmp.firstNameAr.trim(),
      lastNameAr: newEmp.lastNameAr.trim(),
      firstNameEn: newEmp.firstNameEn
        ? newEmp.firstNameEn.trim()
        : transliterateArabicName(newEmp.firstNameAr.trim()),
      lastNameEn: newEmp.lastNameEn
        ? newEmp.lastNameEn.trim()
        : transliterateArabicName(newEmp.lastNameAr.trim()),
      identityType: newEmp.identityType,
      nationalIdOrIqama: newEmp.nationalIdOrIqama.trim(),
      nationalIdExpiry: newEmp.nationalIdExpiry || undefined,
      nationality: newEmp.nationality.trim(),
      religion: newEmp.religion || undefined,
      gender: newEmp.gender || undefined,
      birthDate: newEmp.birthDate || "",
      maritalStatus: newEmp.maritalStatus || undefined,
      dependentsCount: Number(newEmp.dependentsCount) || 0,
      avatarUrl: newEmp.avatarUrl || undefined,

      // Step 3: Work & Organizational
      region: newEmp.region || undefined,
      subsidiaryId: newEmp.subsidiaryId || "",
      subsidiaryName: sub?.nameAr || newEmp.subsidiaryName || undefined,
      workLocationId: newEmp.workLocationId || "",
      workLocationName: loc?.nameAr || newEmp.workLocationName || undefined,
      mainDepartment: newEmp.mainDepartment || undefined,
      careerTrack: newEmp.careerTrack || undefined,
      departmentId: newEmp.departmentId || "",
      departmentName: dept?.nameAr || newEmp.departmentName || undefined,
      sector: newEmp.sector || undefined,
      jobGrade: newEmp.jobGrade ? newEmp.jobGrade.trim() : undefined,
      managerId: newEmp.managerId || null,
      managerName: mgr ? `${mgr.firstNameAr} ${mgr.lastNameAr}`.trim() : undefined,
      shiftId: newEmp.shiftId || undefined,
      currentRoleName: newEmp.currentRoleName || undefined,
      specialization: newEmp.specialization || undefined,
      jobTitleAr: (newEmp.jobTitleAr || newEmp.currentRoleName || "موظف").trim(),
      jobTitleEn: newEmp.jobTitleEn ? newEmp.jobTitleEn.trim() : "",
      costCenter: newEmp.costCenter ? newEmp.costCenter.trim() : undefined,
      workType: resolvedWorkType,
      hireDate: newEmp.hireDate || "",
      joiningDate: newEmp.joiningDate || newEmp.hireDate || undefined,
      annualLeaveCalculation: newEmp.annualLeaveCalculation || undefined,
      experienceYears: Number(newEmp.experienceYears) || 0,
      probationDays: Math.max(0, Number(newEmp.probationDays) || 0),
      probationEndDate: computedProbationEnd,
      kingdomEntryDate: newEmp.kingdomEntryDate || undefined,
      highestQualification: newEmp.highestQualification || undefined,
      educationDegree: newEmp.highestQualification || undefined,

      // Step 2: Contact & Addresses
      email: newEmp.email.trim(),
      personalEmail: newEmp.personalEmail ? newEmp.personalEmail.trim() : undefined,
      phone: newEmp.phone ? newEmp.phone.trim() : "",
      secondaryPhone: newEmp.secondaryPhone ? newEmp.secondaryPhone.trim() : undefined,
      workPhone: newEmp.workPhone ? newEmp.workPhone.trim() : undefined,
      birthPlace: newEmp.birthPlace ? newEmp.birthPlace.trim() : undefined,
      currentResidenceAddress: newEmp.currentResidenceAddress || undefined,
      shortNationalAddress: newEmp.shortNationalAddress || undefined,
      homeCountryAddress:
        newEmp.homeCountry || newEmp.homeCity || newEmp.homeDetailedAddress || newEmp.homePhone
          ? {
              country: newEmp.homeCountry || undefined,
              city: newEmp.homeCity || undefined,
              detailedAddress: newEmp.homeDetailedAddress || undefined,
              phone: newEmp.homePhone || undefined,
            }
          : undefined,
      nationalAddress: {
        buildingNo: newEmp.buildingNo || "",
        street: newEmp.street || "",
        district: newEmp.district || "",
        city: newEmp.city || "",
        postalCode: newEmp.postalCode || "",
        additionalNo: newEmp.additionalNo || "",
      },
      emergencyContact:
        newEmp.emergencyContactName || newEmp.emergencyContactPhone
          ? {
              name: newEmp.emergencyContactName || "",
              relation: newEmp.emergencyContactRelation || "",
              phone: newEmp.emergencyContactPhone || "",
            }
          : undefined,

      // Step 5: Financial
      basicSalary: b,
      housingAllowance: h,
      transportAllowance: tr,
      otherAllowances: customAllowancesSum,
      totalSalary: total,
      jobCategory: newEmp.jobCategory || undefined,
      sponsorName: newEmp.sponsorName || undefined,
      paymentMethod: newEmp.paymentMethod,
      bankName: newEmp.paymentMethod === "bank" ? newEmp.bankName || undefined : undefined,
      bankCommissionStatus:
        newEmp.paymentMethod === "bank" ? newEmp.bankCommissionStatus : undefined,
      bankAccountNumber:
        newEmp.paymentMethod === "bank" ? newEmp.bankAccountNumber || undefined : undefined,
      iban: newEmp.paymentMethod === "bank" ? newEmp.iban || undefined : undefined,
      lockBankData: Boolean(newEmp.lockBankData),
      customAllowances: newEmp.customAllowances,
      customDeductions: newEmp.customDeductions,

      // Step 4: Contracts
      contractType: resolvedContractType,
      status: newEmp.status || "active",
      qiwaContractNo: newEmp.qiwaContractNo || undefined,
      contractStartDate: newEmp.contractStartDate || newEmp.hireDate || undefined,
      contractEndDate:
        newEmp.contractDurationType === "indefinite"
          ? undefined
          : newEmp.contractEndDate || undefined,
      contractDurationType: newEmp.contractDurationType,
      annualLeavePolicy:
        newEmp.contractDurationType === "ajeer" ? "نظام أجير (بدون إجازة سنوية)" : newEmp.annualLeavePolicy,
      contractAnnualLeaveDays:
        newEmp.contractDurationType === "ajeer" ? 0 : Number(newEmp.contractAnnualLeaveDays) || 21,
      contractWorkPattern: newEmp.contractWorkPattern,
      workJurisdiction: newEmp.workJurisdiction,
      weeklyWorkDays: Number(newEmp.weeklyWorkDays) || 5,
      workHoursStandard: newEmp.workHoursStandard,
      standardWorkHoursCount: Number(newEmp.standardWorkHoursCount) || 8,
      weeklyRestDays: Math.max(0, 7 - (Number(newEmp.weeklyWorkDays) || 5)),
      qiwaContractClauses: newEmp.qiwaContractClauses || undefined,
      contractAttachmentName: newEmp.contractAttachmentName || undefined,
      contractAttachmentUrl: newEmp.contractAttachmentUrl || undefined,
      contractNotes: newEmp.contractNotes || undefined,
      contractAutoRenew: Boolean(newEmp.contractAutoRenew),
    };

    creatingRef.current = true;
    setCreating(true);
    try {
      const created = await createEmployeeWithResult(empData);
      if (!created) return;

      // If user attached an identity/iqama/passport file in Step 1, archive it automatically into the employee's documents
      if (identityDocFile) {
        const mappedDocType: "national_id" | "iqama" | "passport" | "other" =
          newEmp.identityType === "national_id"
            ? "national_id"
            : newEmp.identityType === "iqama"
              ? "iqama"
              : newEmp.identityType === "passport"
                ? "passport"
                : "other";
        const docTitleAr =
          newEmp.identityType === "national_id"
            ? "صورة الهوية الوطنية"
            : newEmp.identityType === "iqama"
              ? "صورة الإقامة"
              : newEmp.identityType === "passport"
                ? "صورة جواز السفر"
                : "وثيقة رقم الحدود";
        const docTitleEn =
          newEmp.identityType === "national_id"
            ? "National ID Copy"
            : newEmp.identityType === "iqama"
              ? "Iqama Copy"
              : newEmp.identityType === "passport"
                ? "Passport Copy"
                : "Border Number Copy";
        const sizeKb = Math.max(1, Math.round(identityDocFile.size / 1024));
        const fileSizeLabel =
          sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;

        await addEmployeeDocument(
          {
            employeeId: created.id,
            type: mappedDocType,
            titleAr: docTitleAr,
            titleEn: docTitleEn,
            documentNumber: newEmp.nationalIdOrIqama.trim() || created.employeeNo,
            expiryDate: newEmp.nationalIdExpiry || undefined,
            fileUrl: "",
            fileSize: fileSizeLabel,
            status: "valid",
          },
          identityDocFile,
        );
      }

      // If user attached a National Address (SPL) certificate in Step 2, archive it automatically into the employee's documents
      if (nationalAddressDocFile) {
        const sizeKb = Math.max(1, Math.round(nationalAddressDocFile.size / 1024));
        const fileSizeLabel =
          sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
        await addEmployeeDocument(
          {
            employeeId: created.id,
            type: "other",
            titleAr: "شهادة العنوان الوطني (سبل)",
            titleEn: "Saudi National Address Certificate (SPL)",
            documentNumber:
              newEmp.shortNationalAddress.trim() || newEmp.postalCode.trim() || created.employeeNo,
            fileUrl: "",
            fileSize: fileSizeLabel,
            status: "valid",
          },
          nationalAddressDocFile,
        );
      }

      // If user attached a Qiwa contract file in Step 4, archive it automatically into the employee's documents
      if (contractDocFile) {
        const sizeKb = Math.max(1, Math.round(contractDocFile.size / 1024));
        const fileSizeLabel =
          sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;
        await addEmployeeDocument(
          {
            employeeId: created.id,
            type: "contract",
            titleAr: "عقد العمل الموحد (قوى)",
            titleEn: "Unified Employment Contract (Qiwa)",
            documentNumber: newEmp.qiwaContractNo.trim() || created.employeeNo,
            issueDate: newEmp.contractStartDate || newEmp.hireDate || undefined,
            expiryDate:
              newEmp.contractDurationType === "indefinite"
                ? undefined
                : newEmp.contractEndDate || undefined,
            fileUrl: "",
            fileSize: fileSizeLabel,
            status: "valid",
          },
          contractDocFile,
        );
      }

      refetchDirectory();
      resetWizard();
      openEmployeeProfile(created.id);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const openDocumentModal = (emp: Employee, type: DocType) => {
    setDocModalEmployee(emp);
    setDocModalType(type);
  };

  // If Full Profile is active, render Full Profile Screen
  if (activeEmployeeModalId) {
    return (
      <EmployeeFullProfileView employeeId={activeEmployeeModalId} onBack={closeEmployeeProfile} />
    );
  }

  const rangeStart = filteredEmployees.length ? (currentPage - 1) * pageSize + 1 : 0;
  const resultSummary = <span className="text-xs font-semibold text-muted-foreground" role="status">
    عرض <bdi className="font-mono text-foreground">{rangeStart}–{rangeStart ? rangeStart + filteredEmployees.length - 1 : 0}</bdi> من {totalCount} موظف
    {selectedIds.length > 0 && <span className="ms-2 text-primary">المحدد {selectedIds.length}</span>}
  </span>;

  return (
    <div className="space-y-6 min-w-0">
      {/* One-click Al-Andalus Schools rename & exact 500 clean employees reset banner (auto-hides once complete) */}
      <AndalusSchoolSetupCard autoHideWhenComplete />

      {/* Executive Page Header */}
      <div className="classera-page-header">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-xs">
              <IconSymbol name="badge" source="material" filled size={24} className="text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-black text-foreground">دليل وملفات الموظفين الموحد</h1>
              <p className="text-xs text-muted-foreground mt-1">منظومة الموارد البشرية · {company.legalNameAr}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canExportEmployees(currentRole) && (
            <Button variant="outline" size="sm" title="تصدير النتائج الحالية (CSV)"
              className="h-10 rounded-xl text-xs" disabled={isDirectoryFetching || isDirectoryError || !filteredEmployees.length}
              onClick={handleExportSelectedOrAll}>
              <Download className="h-4 w-4" />
              {selectedIds.length ? "تصدير المحدد" : "تصدير الصفحة"} (CSV)
            </Button>
          )}
          {canAccessModule(currentRole, "data_update") && !isDirectoryLoading && !isDirectoryError && (
            <Button variant="outline" size="sm" className="h-10 rounded-xl text-xs border-emerald-600/30 text-emerald-700 dark:text-emerald-400"
              onClick={() => {
                if (pausedDraft && !window.confirm("الانتقال للاستيراد سيفقدك المسودة المؤقتة. هل تريد المتابعة؟")) return;
                void navigate({ to: "/data-update" });
              }}>
              <FileSpreadsheet className="h-4 w-4" />استيراد / رفع البيانات عن طريق شيت إكسيل
            </Button>
          )}
          {canManage && !isDirectoryLoading && !isDirectoryError && (
            <Button
              onClick={() => {
                if (!pausedDraft) setWizardStep(1);
                setIsAddWizardOpen(true);
              }}
              size="sm"
              className="classera-btn-primary rounded-xl font-bold text-xs gap-1.5 shadow-xs h-10 px-5 cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              {pausedDraft ? "متابعة مسودة الموظف" : "إضافة موظف جديد"}
            </Button>
          )}
        </div>
      </div>

      {/* Primary KPI Stats Summary Bar (Compact Screen-Friendly Density) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-muted-foreground block truncate">على رأس العمل / في الخدمة</span>
            <h4 className="text-base sm:text-lg font-black text-foreground mt-0.5 font-tabular-nums font-mono leading-tight">{totalEmployed}</h4>
            <span className="text-[10px] text-emerald-600 font-bold">{totalEmployed > 0 && kpis?.activeEmployees != null ? Math.round((kpis.activeEmployees / totalEmployed) * 100) : (totalEmployed > 0 ? 100 : 0)}% نشط</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-secondary flex items-center justify-center text-primary">
            <Users className="h-4 w-4" />
          </div>
        </div>

        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-emerald-700 block truncate">🇸🇦 الكوادر الوطنية</span>
            <h4 className="text-base sm:text-lg font-black text-emerald-700 mt-0.5 font-tabular-nums font-mono leading-tight">
              {saudiEmployees} ({saudizationRate}%)
            </h4>
            <span className="text-[10px] text-emerald-700 font-bold">نسبة التوطين المحتسبة</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-600">
            <ShieldCheck className="h-4 w-4" />
          </div>
        </div>

        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-muted-foreground block truncate">🌍 الكوادر المقيمة</span>
            <h4 className="text-base sm:text-lg font-black text-foreground mt-0.5 font-tabular-nums font-mono leading-tight">{expatEmployees}</h4>
            <span className="text-[10px] text-muted-foreground font-bold">كوادر غير سعودية</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <Building className="h-4 w-4" />
          </div>
        </div>

        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-amber-700 block truncate">تحت التجربة</span>
            <h4 className="text-base sm:text-lg font-black text-amber-700 mt-0.5 font-tabular-nums font-mono leading-tight">
              {kpis?.hrRestricted ? "خاص بـ HR" : `${probationCount} موظفين`}
            </h4>
            <span className="text-[10px] text-amber-700 font-bold">بانتظار تقييم التثبيت</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
            <Calendar className="h-4 w-4" />
          </div>
        </div>

        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-primary block truncate">في إجازة رسمية</span>
            <h4 className="text-base sm:text-lg font-black text-primary mt-0.5 font-tabular-nums font-mono leading-tight">
              {kpis?.hrRestricted ? "خاص بـ HR" : `${onLeaveCount} موظف`}
            </h4>
            <span className="text-[10px] text-primary font-bold">إجازات سنوية معتمدة</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
            <UserCheck className="h-4 w-4" />
          </div>
        </div>

        <div className="classera-kpi-card px-3 py-2.5 shadow-xs flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-muted-foreground block truncate">وثائق وإقامات قريبة</span>
            <h4 className="text-base sm:text-lg font-black text-destructive mt-0.5 font-tabular-nums font-mono leading-tight">
              {kpis?.hrRestricted ? "خاص بـ HR" : `${expiringDocsCount} تنبيهات`}
            </h4>
            <span className="text-[10px] text-destructive font-bold">أقل من 60 يوماً</span>
          </div>
          <div className="h-8 w-8 shrink-0 rounded-xl bg-destructive/10 flex items-center justify-center text-destructive">
            <AlertTriangle className="h-4 w-4" />
          </div>
        </div>
      </div>

      {/* FILTER-FIRST GATEWAY: Shown on entry until user chooses filters or clicks "عرض الكل" */}
      {!hasAppliedQuery ? (
        <EmployeeFilterGateway
          draft={gatewayDraft}
          onChangeDraft={handleChangeGatewayDraft}
          onApply={handleApplyGatewayFilters}
          onShowAll={handleShowAllEmployees}
          onReset={handleResetFilters}
          counts={{
            total: totalEmployees,
            active: activeEmployeesCount,
            suspended: suspendedCount,
            payrollHold: payrollHoldCount,
            settled: settledCount,
            probation: probationCount,
            onLeave: onLeaveCount,
          }}
          subsidiaries={subsidiaries.map((s) => ({ id: s.id, nameAr: s.nameAr }))}
          departments={orgUnits.map((u) => ({ id: u.id, nameAr: u.nameAr }))}
          workLocations={workLocations.map((l) => ({ id: l.id, nameAr: l.nameAr }))}
          nationalities={[]}
          isHrUser={isHrUser}
          canViewPayroll={canAccessModule(currentRole, "payroll")}
          companyName={company.legalNameAr}
        />
      ) : (
        <>
          <EmployeeActiveQueryBanner
            activeDraft={gatewayDraft}
            matchedCount={totalCount}
            isLoading={isDirectoryLoading || isDirectoryFetching}
            onQuickStatusChange={(status) => {
              setSelectedStatus(status);
              setCurrentPage(1);
            }}
            onBackToGateway={handleBackToGateway}
            onResetFilters={handleResetFilters}
            lookups={{
              departments: orgUnits.map((u) => ({ id: u.id, nameAr: u.nameAr })),
              subsidiaries: subsidiaries.map((s) => ({ id: s.id, nameAr: s.nameAr })),
              locations: workLocations.map((l) => ({ id: l.id, nameAr: l.nameAr })),
            }}
            counts={{
              total: totalEmployees,
              active: activeEmployeesCount,
              suspended: suspendedCount,
              payrollHold: payrollHoldCount,
              settled: settledCount,
            }}
          />

      {/* Quick Filter Pills Bar */}
      <div className="flex items-center gap-2 overflow-x-auto xl:flex-wrap pb-1 text-xs">
        <span className="text-xs font-black text-muted-foreground whitespace-nowrap ml-1 flex items-center gap-1">
          <Filter className="h-3.5 w-3.5 text-primary" />
          تصنيف الكوادر:
        </span>
        <button
          type="button"
          aria-pressed={quickPreset === "all"} onClick={() => setQuickPreset("all")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "all"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          الكل ({totalEmployees})
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "saudi"} onClick={() => setQuickPreset("saudi")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "saudi"
              ? "bg-emerald-600 text-white shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          🇸🇦 السعوديون ({saudiEmployees})
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "expat"} onClick={() => setQuickPreset("expat")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "expat"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          🌍 المقيمون ({expatEmployees})
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "probation"} onClick={() => setQuickPreset("probation")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "probation"
              ? "bg-amber-600 text-white shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          ⏳ تحت التجربة ({probationCount})
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "on_leave"} onClick={() => setQuickPreset("on_leave")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "on_leave"
              ? "bg-blue-600 text-white shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          🏖️ في إجازة ({onLeaveCount})
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "remote_hybrid"} onClick={() => setQuickPreset("remote_hybrid")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "remote_hybrid"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          🌐 عمل عن بعد وهجين
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "complete_profile"} onClick={() => setQuickPreset("complete_profile")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "complete_profile"
              ? "bg-emerald-600 text-white shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          ⭐ ملفات مكتملة (95%+)
        </button>
        <button
          type="button"
          aria-pressed={quickPreset === "expiring_docs"} onClick={() => setQuickPreset("expiring_docs")}
          className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
            quickPreset === "expiring_docs"
              ? "bg-destructive text-white shadow-xs"
              : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
          }`}
        >
          ⚠️ وثائق قاربت الانتهاء ({expiringDocsCount})
        </button>
      </div>

      {/* Main Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-3">
        {/* Search input */}
        <div className="relative min-w-0 flex-[1_1_20rem]">
          <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder={
              isHrUser
                ? "بحث بالاسم، الرقم الوظيفي، الهوية/الإقامة، المسمى، أو البريد..."
                : "بحث بالاسم، الرقم الوظيفي، المسمى، أو البريد..."
            }
            aria-label="بحث في دليل الموظفين" value={searchTerm}
            onChange={(e) => { setCurrentPage(1); setSearchTerm(e.target.value); }}
            className="w-full h-10 rounded-full border border-border/80 bg-muted/40 pr-9 pl-4 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
          />
          {searchTerm && (
            <button
              type="button"
              aria-label="مسح البحث" onClick={() => setSearchTerm("")}
              className="absolute left-3 top-2.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* View Switcher & Advanced Filter Toggles */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start">
          {/* View Mode Toggle: Table vs Cards */}
          <div className="flex items-center bg-muted/60 p-0.5 rounded-full border border-border/80">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                viewMode === "table"
                  ? "bg-card text-primary shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              جدول
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                viewMode === "cards"
                  ? "bg-card text-primary shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              بطاقات
            </button>
          </div>

          {/* Server-Side Sort Dropdown */}
          <select
            aria-label="ترتيب الدليل" value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value);
              setCurrentPage(1);
            }}
            className="h-10 rounded-full border border-border/80 bg-muted/40 px-3.5 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs cursor-pointer"
          >
            <option value="name_asc">الترتيب: الاسم (أ - ي)</option>
            <option value="name_desc">الترتيب: الاسم (ي - أ)</option>
            <option value="hire_date_desc">الترتيب: تاريخ التعيين (الأحدث)</option>
            <option value="hire_date_asc">الترتيب: تاريخ التعيين (الأقدم)</option>
            <option value="employee_no_asc">الترتيب: الرقم الوظيفي</option>
          </select>

          {viewMode === "table" && <Button variant="outline" size="sm" className="h-10 rounded-xl text-xs"
              aria-expanded={columnsOpen} onClick={() => setColumnsOpen(!columnsOpen)}>
              <LayoutGrid className="h-4 w-4" />الأعمدة
            </Button>}
            {/* Advanced Filters Button */}
          <Button
            variant={isFilterPanelOpen ? "default" : "outline"}
            size="sm"
            aria-expanded={isFilterPanelOpen} onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
            className={`rounded-full text-xs font-bold gap-1.5 h-10 px-4 shadow-xs ${
              isFilterPanelOpen ? "bg-primary text-primary-foreground" : "border-border/80"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            تصفية متقدمة
            {activeFiltersCount > 0 && (
              <Badge className="bg-primary-foreground text-primary text-[10px] rounded-full h-5 px-1.5 font-bold">
                {activeFiltersCount}
              </Badge>
            )}
          </Button>

          {hasCriteria && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="rounded-full text-xs font-bold text-destructive hover:bg-destructive/10 h-10 px-3"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              إعادة ضبط
            </Button>
          )}
        </div>
      </div>

      {columnsOpen && viewMode === "table" && (
        <fieldset className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card px-4 py-3 text-xs">
          <legend className="px-2 font-bold">الأعمدة المعروضة في الجدول</legend>
          {columns.filter(([id]) => id !== 6 || canAccessModule(currentRole, "payroll")).map(([id, label]) =>
            <label key={id} className="flex gap-2 items-center cursor-pointer">
              <input type="checkbox" className="size-4 accent-primary" checked={showColumn(id)}
                onChange={() => setHiddenColumns(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id])} />
              {label}
            </label>)}
          <button type="button" className="text-primary font-bold" onClick={() => setHiddenColumns([6])}>استعادة الافتراضي</button>
          <span className="text-muted-foreground">اختيار الأعمدة يخص العرض فقط. يعتمد التصدير على صلاحياتك.</span>
        </fieldset>
      )}
      {/* Collapsible Advanced Filters Drawer Panel */}
      {isFilterPanelOpen && (
        <div className="rounded-3xl border border-primary/20 bg-card p-5 shadow-sm space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <h3 className="text-xs font-black text-foreground flex items-center gap-2">
              <Filter className="h-4 w-4 text-primary" />
              لوحة التصفية المتقدمة والتخصيص الشامل
            </h3>
            <span className="text-xs font-bold text-primary font-mono">
              {!isDirectoryLoading && !isDirectoryError && <>النتائج المطابقة {totalCount}</>}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
            {/* Subsidiary Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الشركة والكيان التابع</label>
              <select
                value={selectedSubsidiary}
                onChange={(e) => setSelectedSubsidiary(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الكيانات والشركات</option>
                {subsidiaries.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Department Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الإدارة / القطاع</label>
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الإدارات والأقسام</option>
                {orgUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Location Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">مقر وفرع العمل</label>
              <select
                value={selectedLoc}
                onChange={(e) => setSelectedLoc(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الفروع والمواقع</option>
                {workLocations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.nameAr}
                  </option>
                ))}
              </select>
            </div>

            {/* Job Status Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الحالة الوظيفية</label>
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الحالات</option>
                <option value="active">مفعّل / نشط على رأس العمل</option>
                <option value="suspended">موقوف عن العمل</option>
                <option value="payroll_hold">موقوف من المسير (إيقاف راتب)</option>
                <option value="settled">من تمت تصفيتهم</option>
                <option value="probation">تحت التجربة</option>
                <option value="on_leave">في إجازة</option>
                <option value="terminated">منتهي الخدمة</option>
              </select>
            </div>

            {/* Main Department Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">القسم الرئيسي / الإدارة العامة</label>
              <input
                type="text"
                value={selectedMainDepartment === "all" ? "" : selectedMainDepartment}
                onChange={(e) => setSelectedMainDepartment(e.target.value || "all")}
                placeholder="مثال: الشؤون الأكاديمية، العمليات..."
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {/* Job Category Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الفئة الوظيفية</label>
              <select
                value={selectedJobCategory}
                onChange={(e) => setSelectedJobCategory(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الفئات الوظيفية</option>
                {JOB_CATEGORY_FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* Job Grade / Level Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">المستوى الوظيفي / الدرجة</label>
              <select
                value={selectedJobGrade}
                onChange={(e) => setSelectedJobGrade(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة المستويات والدرجات</option>
                {JOB_GRADE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* Specialization Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">التخصص المهني</label>
              <input
                type="text"
                value={selectedSpecialization}
                onChange={(e) => setSelectedSpecialization(e.target.value)}
                placeholder="مثال: محاسبة، برمجة، موارد بشرية..."
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {/* Work Type Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">بيئة العمل</label>
              <select
                value={selectedWorkType}
                onChange={(e) => setSelectedWorkType(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة بيئات العمل</option>
                {WORK_TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Sector Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">القطاع</label>
              <input
                type="text"
                value={selectedSector}
                onChange={(e) => setSelectedSector(e.target.value)}
                placeholder="مثال: التعليم، التقنية، التجزئة..."
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {/* Contract Type Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">نوع العقد</label>
              <select
                value={selectedContractType}
                onChange={(e) => setSelectedContractType(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة أنواع العقود</option>
                <option value="full_time">دوام كامل (Full Time)</option>
                <option value="part_time">دوام جزئي (Part Time)</option>
                <option value="flexible">عمل مرن (Flexible)</option>
                <option value="remote">عن بعد (Remote)</option>
              </select>
            </div>

            {/* Nationality Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الجنسية والتوطين</label>
              <select
                value={selectedNationality}
                onChange={(e) => setSelectedNationality(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كافة الجنسيات</option>
                <option value="saudi">🇸🇦 مواطن سعودي</option>
                <option value="expat">🌍 مقيم</option>
              </select>
            </div>

            {/* Gender Filter */}
            <div className="space-y-1.5">
              <label className="font-bold text-muted-foreground">الجنس</label>
              <select
                value={selectedGender}
                onChange={(e) => setSelectedGender(e.target.value)}
                className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-semibold text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">الكل (ذكور وإناث)</option>
                <option value="male">ذكور</option>
                <option value="female">إناث</option>
              </select>
            </div>

            {/* Basic Salary Range (Payroll permission only) */}
            {canAccessModule(currentRole, "payroll") && (
              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">نطاق الراتب الأساسي (ر.س)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    placeholder="من"
                    value={minSalary}
                    onChange={(e) => setMinSalary(e.target.value ? Number(e.target.value) : "")}
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-mono text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <span className="text-muted-foreground font-bold">-</span>
                  <input
                    type="number"
                    placeholder="إلى"
                    value={maxSalary}
                    onChange={(e) => setMaxSalary(e.target.value ? Number(e.target.value) : "")}
                    className="w-full h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 font-mono text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {isFilterPanelOpen && canAccessModule(currentRole, "setup") && <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => navigate({ to: "/setup?tab=org" as any })}
            variant="outline"
            size="sm"
            className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
          >
            <Settings className="h-4 w-4 text-primary" />
            تهيئة الهيكل والمناصب
          </Button>
          <Button
            onClick={() => navigate({ to: "/setup?tab=users" as any })}
            variant="outline"
            size="sm"
            className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
          >
            <Settings className="h-4 w-4 text-indigo-600" />
            حوكمة الصلاحيات
          </Button>
      </div>}
      {(isDirectoryLoading || isDirectoryError) && (
        <section className="rounded-2xl border bg-card p-6 text-center text-sm" aria-busy={isDirectoryFetching}>
          {isDirectoryError ? <><p role="alert">تعذر تحميل بيانات الموظفين. لا يمكن تحديد عدد الموظفين حاليًا.</p>
            <Button variant="outline" className="mt-3" disabled={isDirectoryFetching} onClick={() => void refetchDirectory()}>إعادة المحاولة</Button></>
            : <p role="status">جارٍ تحميل بيانات الموظفين...</p>}
        </section>
      )}
      {/* VIEW 1: TABLE VIEW */}
      {!isDirectoryLoading && !isDirectoryError && viewMode === "table" && (
        <div className="rounded-3xl border border-border/80 bg-card overflow-hidden shadow-xs p-2 sm:p-3 space-y-3">
          <div className="flex justify-between items-center px-1">
            {resultSummary}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/60">
            <table className="w-full text-xs whitespace-nowrap">
              <thead className="classera-table-head">
                <tr>
                  <th hidden={!showColumn(1)} className="py-3 px-3 text-center w-10">
                    <input
                      type="checkbox"
                      aria-label="تحديد موظفي الصفحة"
                      checked={isAllSelected}
                      onChange={handleToggleSelectAll}
                      className="rounded accent-primary cursor-pointer h-4 w-4"
                    />
                  </th>
                  <th hidden={!showColumn(2)} className="py-2.5 px-3 text-start">الموظف والبيانات الشخصية</th>
                  <th hidden={!showColumn(3)} className="py-2.5 px-3 text-start">الرقم الوظيفي والدرجة</th>
                  <th hidden={!showColumn(4)} className="py-2.5 px-3 text-start">القسم والكيان التابع</th>
                  <th hidden={!showColumn(5)} className="py-2.5 px-3 text-start">المسمى وبيئة العمل</th>
                  <th hidden={!showColumn(6)} className="py-2.5 px-3 text-start">الراتب الأساسي والإجمالي</th>
                  <th hidden={!showColumn(7)} className="py-2.5 px-3 text-start">الحالة وسنوات الخدمة</th>
                  <th hidden={!showColumn(8)} className="py-2.5 px-3 text-start">اكتمال الملف</th>
                  <th hidden={!showColumn(9)} className="py-2.5 px-3 text-center">إجراءات والملف 360°</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredEmployees.map((emp) => {
                  const isSelected = selectedIds.includes(emp.id);
                  return (
                    <tr
                      key={emp.id}
                      className={`classera-table-row group ${
                        isSelected ? "bg-primary/5" : ""
                      }`}
                    >
                      <td hidden={!showColumn(1)} className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectOne(emp.id)}
                          className="rounded accent-primary cursor-pointer h-4 w-4"
                        />
                      </td>
                      <td hidden={!showColumn(2)} className="py-2.5 px-3">
                        <div
                          onClick={() => openEmployeeProfile(emp as unknown as Employee)}
                          className="flex items-center gap-3 cursor-pointer hover:opacity-85"
                        >
                          <EmployeeAvatar
                            avatarUrl={emp.avatarUrl}
                            avatarStoragePath={emp.avatarStoragePath}
                            name={emp.firstNameAr}
                            className="h-9 w-9 rounded-full border-2 border-primary/20 object-cover shadow-xs group-hover:ring-2 group-hover:ring-primary/50 transition-all"
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-black text-foreground group-hover:text-primary group-hover:underline transition-colors block text-sm">
                                {language === "ar"
                                  ? `${emp.firstNameAr} ${emp.lastNameAr}`
                                  : `${emp.firstNameEn} ${emp.lastNameEn}`}
                              </span>
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                                {emp.nationality}
                              </span>
                            </div>
                            <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                              {emp.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td hidden={!showColumn(3)} className="py-2.5 px-3">
                        <span className="font-mono font-bold text-foreground block">
                          {emp.employeeNo}
                        </span>
                        <span className="text-[10px] text-primary font-bold">
                          {emp.jobGrade || "غير محدد"}
                        </span>
                      </td>
                      <td hidden={!showColumn(4)} className="py-2.5 px-3">
                        <span className="font-bold text-foreground block">
                          {emp.departmentName}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {emp.subsidiaryName || "غير محدد"}
                        </span>
                      </td>
                      <td hidden={!showColumn(5)} className="py-2.5 px-3">
                        <span className="text-foreground font-semibold block">
                          {emp.jobTitleAr || emp.jobTitle}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-bold">
                          {emp.workType === "remote"
                            ? "🌐 عن بعد"
                            : emp.workType === "hybrid"
                              ? "💼 هجين"
                              : "🏢 حضوري"}
                        </span>
                      </td>
                      <td hidden={!showColumn(6)} className="py-2.5 px-3">
                        {canAccessModule(currentRole, "payroll") && emp.totalSalary != null ? (
                          <>
                            <span className="font-black text-primary font-mono block text-sm">
                              {emp.totalSalary.toLocaleString()} {t.currency}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              أساسي: {(emp.basicSalary ?? 0).toLocaleString()}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground font-mono">••••••</span>
                        )}
                      </td>
                      <td hidden={!showColumn(7)} className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1 mb-1">
                          <Badge
                            variant="outline"
                            className={`text-[10px] rounded-full px-2.5 font-bold w-fit ${
                              emp.status === "active"
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                                : emp.status === "probation"
                                  ? "bg-amber-500/10 text-amber-700 border-amber-200"
                                  : emp.status === "on_leave"
                                    ? "bg-blue-500/10 text-blue-700 border-blue-200"
                                    : emp.status === "terminated"
                                      ? "bg-slate-500/10 text-slate-700 border-slate-300"
                                      : "bg-amber-500/10 text-amber-800 border-amber-300"
                            }`}
                          >
                            {emp.status === "active"
                              ? "مفعّل (نشط)"
                              : emp.status === "probation"
                                ? "تحت التجربة"
                                : emp.status === "on_leave"
                                  ? "في إجازة"
                                  : emp.status === "terminated"
                                    ? "منتهي الخدمة"
                                    : "موقوف"}
                          </Badge>
                          {emp.payrollHold && (
                            <Badge
                              variant="outline"
                              className="text-[10px] rounded-full px-2 font-bold bg-rose-500/10 text-rose-700 border-rose-300"
                            >
                              موقوف مسير
                            </Badge>
                          )}
                          {emp.isSettled && (
                            <Badge
                              variant="outline"
                              className="text-[10px] rounded-full px-2 font-bold bg-slate-500/10 text-slate-700 border-slate-300"
                            >
                              تمت تصفيته
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {emp.hireDate ? Math.max(0, Math.floor((Date.now() - new Date(emp.hireDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25))) : 0} سنوات خدمة
                        </span>
                      </td>
                      <td hidden={!showColumn(8)} className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-14 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 rounded-full"
                              style={{ width: `${emp.completionScore}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono font-bold text-muted-foreground">
                            {emp.completionScore}%
                          </span>
                        </div>
                      </td>
                      <td hidden={!showColumn(9)} className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => openEmployeeProfile(emp as unknown as Employee)}
                            className="rounded-full h-8 text-xs font-bold text-primary bg-primary/10 hover:bg-primary hover:text-primary-foreground gap-1 transition-all px-3.5"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            الملف 360°
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openDocumentModal(emp as unknown as Employee, "salary_certificate")}
                            className="rounded-full h-8 text-xs font-bold gap-1 border-border/80 hover:bg-secondary px-3"
                          >
                            <Printer className="h-3 w-3 text-primary" />
                            شهادة راتب
                          </Button>
                          {(canManage || canAccessModule(currentRole, "payroll")) && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isPayrollHoldUpdating}
                              title={emp.payrollHold ? "رفع إيقاف المسير" : "إيقاف الموظف من مسير الرواتب"}
                              onClick={() => void handleTogglePayrollHold(emp)}
                              className={`rounded-full h-8 text-xs font-bold gap-1 px-2.5 ${
                                emp.payrollHold
                                  ? "border-emerald-300 text-emerald-700 hover:bg-emerald-500/10"
                                  : "border-rose-300/80 text-rose-700 hover:bg-rose-500/10"
                              }`}
                            >
                              <Ban className="h-3 w-3" />
                              {emp.payrollHold ? "تفعيل المسير" : "إيقاف مسير"}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={3 + columns.filter(([id]) => showColumn(id)).length} className="text-center py-16 text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-2.5">
                        <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
                          <Users className="h-6 w-6" />
                        </div>
                        <p className="font-bold text-foreground text-sm">
                          {directoryIsEmpty
                            ? "لا توجد سجلات موظفين متاحة ضمن نطاق العرض الحالي"
                            : "لا توجد نتائج مطابقة لبحثك أو الفلاتر المحددة"}
                        </p>
                        {hasCriteria && (
                          <Button size="sm" variant="outline" onClick={handleResetFilters}>
                            مسح البحث والفلاتر
                          </Button>
                        )}
                        {directoryIsEmpty && canManage && (
                          <Button
                            size="sm"
                            onClick={() => setIsAddWizardOpen(true)}
                            className="rounded-full text-xs font-bold gap-2 mt-2 cursor-pointer shadow-xs"
                          >
                            <UserPlus className="h-4 w-4" />
                            إضافة أول موظف
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 px-1 border-t border-border/60">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>عرض</span>
              <select
                aria-label="عدد الموظفين لكل صفحة" value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="h-8 rounded-xl border border-border/80 bg-muted/30 px-2 font-mono text-xs focus:bg-card focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>موظف لكل صفحة</span>
              <span className="mx-1">•</span>
              <span>
                إجمالي الكوادر: <span className="font-mono font-bold text-foreground">{totalCount}</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage <= 1 || isDirectoryLoading}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 text-xs gap-1 rounded-full border-border/80"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابق
              </Button>
              <div className="text-xs font-mono font-bold px-3 py-1 bg-muted/40 rounded-full border border-border/60">
                {currentPage} / {Math.max(1, Math.ceil(totalCount / pageSize))}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= Math.ceil(totalCount / pageSize) || isDirectoryLoading}
                onClick={() => setCurrentPage((p) => Math.min(Math.ceil(totalCount / pageSize), p + 1))}
                className="h-8 px-3 text-xs gap-1 rounded-full border-border/80"
              >
                التالي
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: SMART CARDS GRID VIEW */}
      {!isDirectoryLoading && !isDirectoryError && viewMode === "cards" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center px-1 text-xs">
            {resultSummary}
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="text-xs text-primary font-bold hover:underline"
            >
              {isAllSelected ? "إلغاء تحديد الكل" : "تحديد موظفي الصفحة"}
            </button>
          </div>

          {filteredEmployees.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border/80 bg-card p-12 text-center">
              <div className="flex flex-col items-center justify-center gap-3">
                <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
                  <Users className="h-7 w-7" />
                </div>
                <p className="font-bold text-foreground text-sm">
                  {directoryIsEmpty
                    ? "لا توجد سجلات موظفين متاحة ضمن نطاق العرض الحالي"
                    : "لا توجد نتائج مطابقة لبحثك أو الفلاتر المحددة"}
                </p>
                {hasCriteria && (
                  <Button size="sm" variant="outline" onClick={handleResetFilters}>
                    مسح البحث والفلاتر
                  </Button>
                )}
                {directoryIsEmpty && canManage && (
                  <Button
                    size="sm"
                    onClick={() => setIsAddWizardOpen(true)}
                    className="rounded-full text-xs font-bold gap-2 mt-2 cursor-pointer shadow-xs"
                  >
                    <UserPlus className="h-4 w-4" />
                    إضافة أول موظف
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredEmployees.map((emp) => {
                const isSelected = selectedIds.includes(emp.id);
                const isSaudi = isSaudiNationality(emp.nationality ?? undefined);

                return (
                  <div
                    key={emp.id}
                    className={`rounded-2xl border bg-card p-3.5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-primary/50 relative flex flex-col justify-between space-y-2.5 ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/20 bg-primary/[0.02]"
                        : "border-border/80"
                    }`}
                  >
                    {/* Top Bar with Checkbox & Status */}
                    <div className="flex items-center justify-between">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectOne(emp.id)}
                        className="rounded accent-primary cursor-pointer h-4 w-4"
                      />

                      <div className="flex flex-wrap items-center justify-end gap-1">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                          {isSaudi ? "🇸🇦 سعودي" : "🌍 مقيم"}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] rounded-full px-2.5 font-bold ${
                            emp.status === "active"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                              : emp.status === "probation"
                                ? "bg-amber-500/10 text-amber-700 border-amber-200"
                                : emp.status === "on_leave"
                                  ? "bg-blue-500/10 text-blue-700 border-blue-200"
                                  : emp.status === "terminated"
                                    ? "bg-slate-500/10 text-slate-700 border-slate-300"
                                    : "bg-amber-500/10 text-amber-800 border-amber-300"
                          }`}
                        >
                          {emp.status === "active"
                            ? "مفعّل (نشط)"
                            : emp.status === "probation"
                              ? "تحت التجربة"
                              : emp.status === "on_leave"
                                ? "في إجازة"
                                : emp.status === "terminated"
                                  ? "منتهي الخدمة"
                                  : "موقوف"}
                        </Badge>
                        {emp.payrollHold && (
                          <Badge
                            variant="outline"
                            className="text-[10px] rounded-full px-2 font-bold bg-rose-500/10 text-rose-700 border-rose-300"
                          >
                            موقوف مسير
                          </Badge>
                        )}
                        {emp.isSettled && (
                          <Badge
                            variant="outline"
                            className="text-[10px] rounded-full px-2 font-bold bg-slate-500/10 text-slate-700 border-slate-300"
                          >
                            تمت تصفيته
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Centered Avatar & Names */}
                    <div
                      onClick={() => openEmployeeProfile(emp as unknown as Employee)}
                      className="text-center space-y-2 cursor-pointer group"
                    >
                      <div className="relative inline-block">
                        <EmployeeAvatar
                          avatarUrl={emp.avatarUrl}
                          avatarStoragePath={emp.avatarStoragePath}
                          name={emp.firstNameAr}
                          className="h-16 w-16 rounded-full border-2 border-card object-cover shadow-sm ring-2 ring-primary/20 group-hover:scale-105 transition-transform mx-auto"
                        />
                        <div
                          className={`absolute bottom-0 right-0 h-4 w-4 rounded-full border-2 border-card ${
                            emp.status === "active"
                              ? "bg-emerald-500"
                              : emp.status === "probation"
                                ? "bg-amber-500"
                                : "bg-blue-500"
                          }`}
                        />
                      </div>

                      <div>
                        <h3 className="font-black text-sm text-foreground group-hover:text-primary group-hover:underline transition-colors">
                          {emp.firstNameAr} {emp.lastNameAr}
                        </h3>
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          {emp.firstNameEn} {emp.lastNameEn}
                        </p>
                      </div>

                      <div className="flex items-center justify-center gap-1.5 text-[10px]">
                        <Badge variant="secondary" className="rounded-full px-2 font-mono font-bold">
                          {emp.employeeNo}
                        </Badge>
                        <span className="text-primary font-bold">
                          {emp.jobGrade || "غير محدد"}
                        </span>
                      </div>
                    </div>

                    {/* Job & Department Details */}
                    <div className="rounded-2xl bg-muted/20 border border-border/60 p-3 space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground text-[11px]">المسمى:</span>
                        <span className="font-bold text-foreground text-start truncate max-w-[140px]">
                          {emp.jobTitleAr || emp.jobTitle}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground text-[11px]">الإدارة:</span>
                        <span className="font-semibold text-foreground truncate max-w-[140px]">
                          {emp.departmentName}
                        </span>
                      </div>
                      {canAccessModule(currentRole, "payroll") && emp.totalSalary != null && (
                        <div className="flex justify-between">
                          <span className="text-muted-foreground text-[11px]">الراتب الإجمالي:</span>
                          <span className="font-mono font-black text-primary">
                            {emp.totalSalary.toLocaleString()} ر.س
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => openEmployeeProfile(emp as unknown as Employee)}
                        className="flex-1 rounded-full text-xs font-bold gap-1 bg-primary hover:bg-primary/90 text-primary-foreground h-8 shadow-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        الملف 360°
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openDocumentModal(emp as unknown as Employee, "salary_certificate")}
                        className="rounded-full text-xs font-bold h-8 w-8 p-0 border-border/80 hover:bg-secondary"
                        title="طباعة تعريف راتب"
                      >
                        <Printer className="h-3.5 w-3.5 text-primary" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls for Cards View */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 px-1 border-t border-border/60">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>عرض</span>
              <select
                aria-label="عدد الموظفين لكل صفحة" value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="h-8 rounded-xl border border-border/80 bg-muted/30 px-2 font-mono text-xs focus:bg-card focus:outline-none"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>بطاقة لكل صفحة</span>
              <span className="mx-1">•</span>
              <span>
                إجمالي الكوادر: <span className="font-mono font-bold text-foreground">{totalCount}</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage <= 1 || isDirectoryLoading}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 text-xs gap-1 rounded-full border-border/80"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابق
              </Button>
              <div className="text-xs font-mono font-bold px-3 py-1 bg-muted/40 rounded-full border border-border/60">
                {currentPage} / {Math.max(1, Math.ceil(totalCount / pageSize))}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage >= Math.ceil(totalCount / pageSize) || isDirectoryLoading}
                onClick={() => setCurrentPage((p) => Math.min(Math.ceil(totalCount / pageSize), p + 1))}
                className="h-8 px-3 text-xs gap-1 rounded-full border-border/80"
              >
                التالي
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {/* Floating Bulk Actions Bar */}
      {selectedIds.length > 0 &&
        (canChangeLifecycle(currentRole) || canExportEmployees(currentRole)) && (
          <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-30 rounded-2xl bg-foreground text-background px-4 py-3 shadow-2xl flex w-max max-w-[95vw] flex-wrap justify-center items-center gap-3 animate-in fade-in slide-in-from-bottom-4">
            <span className="text-xs font-black">
              تم تحديد <span className="text-primary font-mono">{selectedIds.length}</span> موظفاً
            </span>

            <div className="h-4 w-px bg-background/30" />

            {canExportEmployees(currentRole) && (
              <Button
                size="sm"
                onClick={handleExportSelectedOrAll}
                className="rounded-full text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white h-8 px-3.5 shadow-xs"
              >
                <Download className="h-3.5 w-3.5" />
                تصدير المحدد (CSV)
              </Button>
            )}

            {canChangeLifecycle(currentRole) && (
              <>
                <Button
                  size="sm"
                  onClick={() => handleBulkStatusUpdate("active")}
                  className="rounded-full text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-8 px-3.5 shadow-xs"
                >
                  تفعيل كـ "نشط"
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkStatusUpdate("probation")}
                  className="rounded-full text-xs font-bold text-background border-background/40 hover:bg-background/20 h-8 px-3"
                >
                  تحت التجربة
                </Button>
              </>
            )}

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-bold text-muted-foreground hover:text-background transition-colors mr-2"
            >
              إلغاء
            </button>
          </div>
        )}

      {/* 5-Step Enterprise Add Employee Wizard Modal */}
      <Dialog open={isAddWizardOpen} onOpenChange={open => open ? setIsAddWizardOpen(true) : closeWizard()}>
        <DialogContent ref={wizardRef} dir="rtl" aria-busy={creating} className="w-[calc(100%-1rem)] max-w-[88rem] grid-cols-[minmax(0,1fr)] rounded-2xl p-3 md:p-5 gap-3 border border-border/80 shadow-2xl overflow-y-auto max-h-[96dvh] [&_input]:min-w-0 [&_select]:min-w-0 [&_h4]:text-sm [&_h4]:text-primary [&_.grid>*]:min-w-0">
          {/* Top Accent Gradient Bar */}
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-400" />

          <DialogHeader className="pt-1 pr-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <DialogTitle className="text-base md:text-lg font-black flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-primary" />
                  إضافة موظف جديد
                </DialogTitle>
                <DialogDescription className="text-xs font-medium text-muted-foreground mt-0.5">
                  استكمال بيانات الموظف بالترتيب: البيانات الشخصية، التواصل، العمل والتعيين، العقد والدوام، ثم الراتب وبيانات الصرف
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className={`text-[10px] font-bold border transition-colors ${
                    wizardLiveScore >= 80
                      ? "border-emerald-500/40 text-emerald-700 bg-emerald-500/10"
                      : wizardLiveScore >= 50
                        ? "border-blue-500/40 text-blue-700 bg-blue-500/10"
                        : "border-amber-500/40 text-amber-700 bg-amber-500/10"
                  }`}
                >
                  <Sparkles className="h-3 w-3 mr-1 inline" />
                  اكتمال البيانات: {wizardLiveScore}%
                </Badge>
                <Badge variant="outline" className="text-[10px] font-bold border-primary/30 text-primary bg-primary/5">
                  الخطوة {wizardStep} من 5
                </Badge>
              </div>
            </div>

            {/* Smooth Animated Progress Track */}
            <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden mt-3">
              <div
                className="h-full bg-gradient-to-r from-primary via-[#00B5FF] to-emerald-500 transition-all duration-300 rounded-full"
                style={{ width: `${(wizardStep / 5) * 100}%` }}
              />
            </div>

            {/* 5-Step Interactive Visual Progress Track */}
            <div className="grid grid-cols-5 gap-1 sm:gap-2 pb-2 border-b border-border/60">
              {[
                { step: 1, title: "البيانات الشخصية", icon: UserCheck, desc: "الهوية والاسم" },
                { step: 2, title: "بيانات التواصل", icon: Phone, desc: "الجوال والبريد" },
                { step: 3, title: "العمل والتعيين", icon: Briefcase, desc: "القسم والوظيفة" },
                { step: 4, title: "العقد والدوام", icon: FileText, desc: "العقد وساعات العمل" },
                { step: 5, title: "الراتب والصرف", icon: Coins, desc: "الأجر وبيانات البنك" },
              ].map((item) => {
                const IconComponent = item.icon;
                return (
                  <button
                    key={item.step}
                    type="button"
                    aria-label={item.title}
                  aria-current={wizardStep === item.step ? "step" : undefined}
                  onClick={() => goToWizardStep(item.step)}
                    className={`flex min-w-0 flex-col md:flex-row items-center gap-1 md:gap-2 px-1 md:px-3 py-2 rounded-xl text-[10px] md:text-xs font-bold transition-all cursor-pointer text-center md:text-start ${
                      wizardStep === item.step
                        ? "bg-primary text-primary-foreground shadow-md ring-2 ring-primary/30 scale-[1.02]"
                        : wizardStep > item.step
                          ? "bg-emerald-500/10 text-emerald-800 border border-emerald-500/30 hover:bg-emerald-500/20"
                          : "bg-muted/60 text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {wizardStep > item.step ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    ) : (
                      <span
                        className={`h-6 w-6 rounded-xl flex items-center justify-center shrink-0 ${
                          wizardStep === item.step
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-muted text-foreground"
                        }`}
                      >
                        <IconComponent className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <span className="block font-bold leading-tight">{item.title}</span>
                      <span
                        className={`text-[9px] font-normal truncate hidden lg:block ${
                          wizardStep === item.step ? "text-primary-foreground/80" : "text-muted-foreground"
                        }`}
                      >
                        {item.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </DialogHeader>

          {wizardErrorStep === wizardStep && employeeStepError(newEmp, wizardStep) && (
            <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm font-bold text-destructive">
              {employeeStepError(newEmp, wizardStep)}
            </div>
          )}

          {/* Interactive Live Preview Employee Summary Banner */}
          <div className="hidden sm:flex rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/[0.04] via-card to-emerald-500/[0.04] p-3 flex-wrap items-center justify-between gap-3 shadow-xs my-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative h-12 w-12 rounded-2xl border-2 border-primary/40 bg-card flex items-center justify-center overflow-hidden shadow-xs shrink-0">
                {newEmp.avatarUrl ? (
                  <img src={newEmp.avatarUrl} alt="صورة الموظف" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-black text-sm text-primary">
                    {(newEmp.firstNameAr || "م").slice(0, 1)}
                    {(newEmp.lastNameAr || "").slice(0, 1)}
                  </span>
                )}
                <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-card" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-xs md:text-sm text-foreground truncate">
                    {`${newEmp.firstNameAr || ""} ${newEmp.lastNameAr || ""}`.trim() || "اسم الموظف الجديد"}
                  </h3>
                  <Badge variant="outline" className="text-[9px] font-mono border-primary/30 text-primary bg-primary/5">
                    {newEmp.employeeNo?.trim() || "رقم وظيفي تلقائي"}
                  </Badge>
                  {newEmp.nationality && (
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-bold ${
                        newEmp.nationality === "سعودي"
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-400"
                          : "bg-blue-500/10 text-blue-700 border-blue-400"
                      }`}
                    >
                      {newEmp.nationality}
                    </Badge>
                  )}
                  {newEmp.identityType && (
                    <span className="text-[10px] font-mono text-muted-foreground hidden sm:inline">
                      {newEmp.nationalIdOrIqama || "لم يتم تسجيل الهوية بعد"}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
                  <span className="font-mono text-foreground/80">
                    {newEmp.firstNameEn || newEmp.lastNameEn
                      ? `${newEmp.firstNameEn || ""} ${newEmp.lastNameEn || ""}`.trim()
                      : "Name in English"}
                  </span>
                  <span>•</span>
                  <span>{newEmp.jobTitleAr || "المسمى الوظيفي"}</span>
                  <span>•</span>
                  <span>
                    {orgUnits.find((u) => u.id === newEmp.departmentId)?.nameAr ||
                      newEmp.mainDepartment ||
                      "القسم"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 mr-auto shrink-0">
              <div className="text-end">
                <div className="text-[10px] text-muted-foreground font-bold">مؤشر جاهزية الملف</div>
                <div className="text-xs font-black font-mono text-foreground">{wizardLiveScore}%</div>
              </div>
              <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    wizardLiveScore >= 80 ? "bg-emerald-500" : wizardLiveScore >= 50 ? "bg-blue-500" : "bg-amber-500"
                  }`}
                  style={{ width: `${wizardLiveScore}%` }}
                />
              </div>
            </div>
          </div>

          {/* ================================================================= */}
          {/* STEP 1: البيانات الشخصية (Personal Information)                   */}
          {/* ================================================================= */}
          {wizardStep === 1 && (
            <div className="space-y-5 py-3 text-xs">
              {/* Employee Photo Upload + Employee No & Biometric ID */}
              <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="relative h-16 w-16 rounded-2xl border-2 border-primary/30 bg-card flex items-center justify-center overflow-hidden shadow-xs shrink-0">
                    {newEmp.avatarUrl ? (
                      <img src={newEmp.avatarUrl} alt="صورة الموظف" className="h-full w-full object-cover" />
                    ) : (
                      <Users className="h-7 w-7 text-muted-foreground" />
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-black text-foreground block">الصورة الشخصية للموظف</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 text-primary hover:bg-primary/20 font-bold text-[11px] cursor-pointer transition-colors">
                        <span>رفع صورة شخصية</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
                              e.target.value = "";
                              toast.error("اختر صورة PNG أو JPG أو WEBP بحجم لا يتجاوز ٥ ميجابايت");
                              return;
                            }
                            const version = ++avatarVersion.current;
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (version === avatarVersion.current && typeof reader.result === "string") {
                                setNewEmp((prev) => ({ ...prev, avatarUrl: reader.result as string }));
                              }
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                      {newEmp.avatarUrl && (
                        <button
                          type="button"
                          onClick={() => { avatarVersion.current++; setNewEmp((prev) => ({ ...prev, avatarUrl: "" })); }}
                          className="text-[11px] text-rose-600 font-bold hover:underline"
                        >
                          إزالة الصورة
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">PNG, JPG, WEBP بحد أقصى 5 ميجابايت</p>
                  </div>
                </div>

                {/* Controllable Employee No & Biometric ID */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full md:w-auto md:min-w-[380px]">
                  <div className="space-y-1">
                    <label className="font-bold text-foreground flex items-center justify-between gap-1">
                      <span>الرقم الوظيفي</span>
                      <button
                        type="button"
                        onClick={() => {
                          const prefix = basicDataState.general.employeeCodePrefix || "EMP-";
                          const nextNum =
                            (basicDataState.general.employeeCodeStartNumber || 1001) +
                            directoryEmployees.length;
                          setNewEmp((prev) => ({
                            ...prev,
                            employeeNo: `${prefix}${nextNum}`,
                          }));
                        }}
                        className="text-[10px] text-primary font-bold hover:underline cursor-pointer"
                      >
                        توليد تلقائي
                      </button>
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={newEmp.employeeNo}
                      onChange={(e) => setNewEmp({ ...newEmp, employeeNo: e.target.value })}
                      aria-label="الرقم الوظيفي"
                      placeholder="مثال: EMP-1001 (أو يُولّد تلقائياً)"
                      className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 font-mono text-xs text-right focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-foreground flex items-center justify-between gap-1">
                      <span>رقم البصمة (جهاز الحضور)</span>
                      {newEmp.employeeNo.trim() ? (
                        <button
                          type="button"
                          onClick={() =>
                            setNewEmp((prev) => ({
                              ...prev,
                              biometricId: prev.employeeNo.replace(/\D/g, "") || prev.employeeNo.trim(),
                            }))
                          }
                          className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer"
                        >
                          مطابقة الرقم الوظيفي
                        </button>
                      ) : (
                        <span className="text-[10px] text-emerald-600 font-semibold">ربط البصمة</span>
                      )}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={newEmp.biometricId}
                      onChange={(e) => setNewEmp({ ...newEmp, biometricId: e.target.value })}
                      placeholder="مثال: BIO-4092 أو 1001"
                      className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 font-mono text-xs text-right focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>

              {/* Arabic Name with Real-time Automatic English Transliteration */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4 text-primary" />
                    الاسم النظامي (مع التحويل التلقائي الفوري للغة الإنجليزية)
                  </h4>
                  <Badge variant="secondary" className="text-[10px] font-bold">
                    ترجمة صوتية تلقائية
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الاسم الأول (بالعربي) *</label>
                    <input
                      type="text"
                      aria-label="الاسم الأول بالعربي" aria-required="true"
                      value={newEmp.firstNameAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoEn = transliterateArabicName(val);
                        setNewEmp({
                          ...newEmp,
                          firstNameAr: val,
                          firstNameEn: autoEn || newEmp.firstNameEn,
                        });
                      }}
                      placeholder="مثال: محمد"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">اسم العائلة (بالعربي) *</label>
                    <input
                      type="text"
                      aria-label="اسم العائلة بالعربي" aria-required="true"
                      value={newEmp.lastNameAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoEn = transliterateArabicName(val);
                        setNewEmp({
                          ...newEmp,
                          lastNameAr: val,
                          lastNameEn: autoEn || newEmp.lastNameEn,
                        });
                      }}
                      placeholder="مثال: العتيبي"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الاسم الأول (بالإنجليزية)</label>
                    <input
                      type="text"
                      value={newEmp.firstNameEn}
                      onChange={(e) => setNewEmp({ ...newEmp, firstNameEn: e.target.value })}
                      placeholder="Mohammed"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">اسم العائلة (بالإنجليزية)</label>
                    <input
                      type="text"
                      value={newEmp.lastNameEn}
                      onChange={(e) => setNewEmp({ ...newEmp, lastNameEn: e.target.value })}
                      placeholder="Al-Otaibi"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Identity Type & Civil Demographics */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    بيانات الهوية والحالة الشخصية
                  </h4>
                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      { id: "national_id", label: "هوية وطنية" },
                      { id: "iqama", label: "إقامة" },
                      { id: "passport", label: "جواز سفر" },
                      { id: "border_number", label: "رقم حدود" },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() =>
                          setNewEmp({
                            ...newEmp,
                            identityType: pill.id as
                              | "national_id"
                              | "iqama"
                              | "passport"
                              | "border_number",
                          })
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                          newEmp.identityType === pill.id
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "bg-muted/80 text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 1: Identity Type, Number, Expiry & File Upload — perfectly aligned 4-column row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">
                      نوع الهوية *
                    </label>
                    <select
                      value={newEmp.identityType}
                      onChange={(e) =>
                        setNewEmp({
                          ...newEmp,
                          identityType: e.target.value as
                            | "national_id"
                            | "iqama"
                            | "passport"
                            | "border_number",
                        })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="national_id">هوية وطنية</option>
                      <option value="iqama">إقامة نظامية</option>
                      <option value="passport">جواز سفر</option>
                      <option value="border_number">رقم حدود</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5">
                      <label className="font-bold text-foreground">
                        {newEmp.identityType === "national_id"
                          ? "رقم الهوية الوطنية *"
                          : newEmp.identityType === "iqama"
                            ? "رقم الإقامة *"
                            : newEmp.identityType === "passport"
                              ? "رقم جواز السفر *"
                              : "رقم الحدود *"}
                      </label>
                      {newEmp.nationalIdOrIqama && newEmp.nationalIdOrIqama.length === 10 && (
                        <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> 10 أرقام
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      value={newEmp.nationalIdOrIqama}
                      onChange={(e) => setNewEmp({ ...newEmp, nationalIdOrIqama: e.target.value })}
                      placeholder={
                        newEmp.identityType === "national_id"
                          ? "10XXXXXXXX"
                          : newEmp.identityType === "iqama"
                            ? "2XXXXXXXXX"
                            : newEmp.identityType === "passport"
                              ? "A12345678"
                              : "3XXXXXXXXX"
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">
                      تاريخ انتهاء الوثيقة
                    </label>
                    <input
                      type="date"
                      dir="ltr"
                      value={newEmp.nationalIdExpiry}
                      onChange={(e) => setNewEmp({ ...newEmp, nationalIdExpiry: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5">
                      <label className="font-bold text-foreground">
                        {newEmp.identityType === "national_id"
                          ? "ملف الهوية الوطنية"
                          : newEmp.identityType === "iqama"
                            ? "ملف الإقامة"
                            : newEmp.identityType === "passport"
                              ? "ملف جواز السفر"
                              : "ملف رقم الحدود"}
                      </label>
                      {identityDocFile && (
                        <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> مرفق جاهز
                        </span>
                      )}
                    </div>
                    <input
                      ref={identityDocInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        void handleSelectIdentityFile(file);
                        e.target.value = "";
                      }}
                    />
                    {identityDocFile ? (
                      <div
                        className={`flex items-center justify-between gap-2 h-10 rounded-xl border px-3 ${
                          identityVerification.status === "mismatch"
                            ? "border-rose-400 bg-rose-500/10"
                            : identityVerification.status === "matched"
                              ? "border-emerald-400 bg-emerald-500/10"
                              : "border-primary/40 bg-primary/5"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Paperclip className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          <span className="text-[11px] font-bold text-foreground truncate">
                            {identityScanning
                              ? `فحص الملف (${identityScanProgress}%)...`
                              : identityDocFile.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIdentityDocFile(null);
                            setIdentityScanRawText(null);
                            setIdentityScanConfidence(undefined);
                            setIdentityScanning(false);
                            setIdentityScanProgress(0);
                            if (identityDocInputRef.current) {
                              identityDocInputRef.current.value = "";
                            }
                          }}
                          title="إزالة الملف"
                          className="h-6 w-6 rounded-lg inline-flex items-center justify-center text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => identityDocInputRef.current?.click()}
                        className="w-full h-10 rounded-xl border border-dashed border-primary/50 bg-primary/5 hover:bg-primary/10 px-3 flex items-center justify-center gap-1.5 text-xs font-bold text-primary transition-colors cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {newEmp.identityType === "national_id"
                            ? "رفع الهوية ومطابقة الرقم"
                            : newEmp.identityType === "iqama"
                              ? "رفع الإقامة ومطابقة الرقم"
                              : newEmp.identityType === "passport"
                                ? "رفع الجواز ومطابقة الرقم"
                                : "رفع الوثيقة ومطابقة الرقم"}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Identity OCR Verification Banner (Match / Mismatch / Auto-Fill) */}
                {identityVerification.status !== "idle" && (
                  <div
                    data-testid="identity-verification-banner"
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      identityVerification.status === "matched"
                        ? "border-emerald-300 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                        : identityVerification.status === "mismatch"
                          ? "border-rose-300 bg-rose-500/10 text-rose-800 dark:text-rose-300"
                          : identityVerification.status === "scanning"
                            ? "border-primary/30 bg-primary/5 text-primary"
                            : "border-amber-300 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {identityVerification.status === "matched" ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : identityVerification.status === "mismatch" ? (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                      )}
                      <span className="font-bold">{identityVerification.messageAr}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {identityVerification.status === "mismatch" &&
                        identityVerification.extractedNumber && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setNewEmp((prev) => ({
                                ...prev,
                                nationalIdOrIqama: identityVerification.extractedNumber || prev.nationalIdOrIqama,
                              }))
                            }
                            className="h-7 rounded-lg text-[11px] font-bold border-rose-400 bg-background hover:bg-rose-500/10 text-rose-700 cursor-pointer"
                          >
                            اعتماد الرقم من الوثيقة ({identityVerification.extractedNumber})
                          </Button>
                        )}
                      {identityVerification.status === "mismatch" &&
                        identityVerification.detectedOtherType && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setNewEmp((prev) => ({
                                ...prev,
                                identityType: identityVerification.detectedOtherType!,
                              }))
                            }
                            className="h-7 rounded-lg text-[11px] font-bold border-amber-400 bg-background cursor-pointer"
                          >
                            تصحيح نوع الهوية تلقائياً
                          </Button>
                        )}
                      {identityVerification.extractedExpiryDate &&
                        identityVerification.extractedExpiryDate !== newEmp.nationalIdExpiry && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setNewEmp((prev) => ({
                                ...prev,
                                nationalIdExpiry: identityVerification.extractedExpiryDate || prev.nationalIdExpiry,
                              }))
                            }
                            className="h-7 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            تعبئة تاريخ الانتهاء ({identityVerification.extractedExpiryDate})
                          </Button>
                        )}
                    </div>
                  </div>
                )}

                {/* Row 2: Demographics — balanced 5-column aligned row (zero orphan fields) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-start pt-1 border-t border-border/50">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">الجنسية *</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("nationalities", "الجنسية", "nationality")}
                        title="إضافة جنسية جديدة للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      list="nationalities-list"
                      aria-label="الجنسية"
                      aria-required="true"
                      aria-invalid={wizardErrorStep === 1 && !newEmp.nationality.trim()}
                      value={newEmp.nationality}
                      onChange={(e) => setNewEmp({ ...newEmp, nationality: e.target.value })}
                      placeholder="اختر أو اكتب الجنسية..."
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.nationalities.slice(0, 6).map((n) => n.nameAr),
                          "سعودي",
                          "مصري",
                        ]),
                      )
                        .slice(0, 6)
                        .map((nat) => (
                          <button
                            key={nat}
                            type="button"
                            onClick={() => setNewEmp({ ...newEmp, nationality: nat })}
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                              newEmp.nationality === nat
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted/70 text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            {nat}
                          </button>
                        ))}
                    </div>
                    <datalist id="nationalities-list">
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.nationalities.map((n) => n.nameAr),
                          "سعودي",
                          "مصري",
                          "أردني",
                          "سوري",
                          "يمني",
                          "سوداني",
                          "لبناني",
                          "فلسطيني",
                          "مغربي",
                          "تونسي",
                          "باكستاني",
                          "هندي",
                          "فلبيني",
                        ]),
                      ).map((nat) => (
                        <option key={nat} value={nat} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">الديانة</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("religions", "الديانة", "religion")}
                        title="إضافة ديانة جديدة للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.religion}
                      onChange={(e) => setNewEmp({ ...newEmp, religion: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">غير محدد</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.religions.map((r) => r.nameAr),
                          "مسلم",
                          "غير مسلم",
                          "أخرى",
                        ]),
                      ).map((rel) => (
                        <option key={rel} value={rel}>
                          {rel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">الجنس</label>
                    <select
                      value={newEmp.gender ?? ""}
                      onChange={(e) => setNewEmp({ ...newEmp, gender: e.target.value as Gender })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر الجنس...</option>
                      <option value="male">ذكر</option>
                      <option value="female">أنثى</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">
                      الحالة الاجتماعية
                    </label>
                    <select
                      value={newEmp.maritalStatus ?? ""}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, maritalStatus: e.target.value as MaritalStatus })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر الحالة...</option>
                      <option value="single">أعزب / عزباء</option>
                      <option value="married">متزوج / متزوجة</option>
                      <option value="divorced">مطلق / مطلقة</option>
                      <option value="widowed">أرمل / أرملة</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">
                      عدد أفراد الأسرة (المعالين)
                    </label>
                    <input
                      type="number"
                      dir="ltr"
                      min={0}
                      max={30}
                      value={newEmp.dependentsCount}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, dependentsCount: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 3: العمل والتعيين (Work & Organizational Data) */}
          {/* ================================================================= */}
          {wizardStep === 3 && (
            <div className="space-y-4 py-3 text-xs">
              {/* Subsection 1: المنطقة والفرع والمسار */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-primary" />
                  أولاً: المنطقة والفرع والمسار التنظيمي
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">المنطقة الإدارية</label>
                    <select
                      value={newEmp.region}
                      onChange={(e) => setNewEmp({ ...newEmp, region: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر المنطقة...</option>
                      <option value="منطقة الرياض">منطقة الرياض</option>
                      <option value="منطقة مكة المكرمة (جدة)">منطقة مكة المكرمة (جدة)</option>
                      <option value="المنطقة الشرقية (الدمام/الخبر)">المنطقة الشرقية (الدمام/الخبر)</option>
                      <option value="منطقة المدينة المنورة">منطقة المدينة المنورة</option>
                      <option value="منطقة القصيم">منطقة القصيم</option>
                      <option value="منطقة عسير">منطقة عسير</option>
                      <option value="منطقة تبوك">منطقة تبوك</option>
                      <option value="منطقة حائل">منطقة حائل</option>
                      <option value="منطقة جازان">منطقة جازان</option>
                      <option value="منطقة نجران">منطقة نجران</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">الفرع / موقع العمل</label>
                    <select
                      value={newEmp.workLocationId}
                      onChange={(e) => {
                        const l = workLocations.find((loc) => loc.id === e.target.value);
                        setNewEmp({
                          ...newEmp,
                          workLocationId: e.target.value,
                          workLocationName: l?.nameAr || "",
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر الفرع من التهيئة...</option>
                      {workLocations.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.nameAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">القسم الرئيسي / الإدارة العامة</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("mainDepartments", "القسم الرئيسي", "mainDepartment")
                        }
                        title="إضافة قسم رئيسي جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.mainDepartment}
                      onChange={(e) => setNewEmp({ ...newEmp, mainDepartment: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر القسم الرئيسي من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.mainDepartments.map((d) => d.nameAr),
                          ...(newEmp.mainDepartment ? [newEmp.mainDepartment] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">المسار الوظيفي</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("tracks", "المسار الوظيفي", "careerTrack")}
                        title="إضافة مسار وظيفي جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.careerTrack}
                      onChange={(e) => setNewEmp({ ...newEmp, careerTrack: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر المسار من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.tracks.map((d) => d.nameAr),
                          "مسار قيادي وتنفيذي",
                          "مسار تقني وهندسي",
                          "مسار إداري وموارد بشرية",
                          "مسار مالي ومحاسبي",
                          ...(newEmp.careerTrack ? [newEmp.careerTrack] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Subsection 2: بيانات الوظيفة والتفاصيل الإدارية */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Briefcase className="h-4 w-4 text-primary" />
                  ثانياً: بيانات الوظيفة والتفاصيل الإدارية
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">القسم / الوحدة التنظيمية</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("departments", "القسم", "departmentId")}
                        title="إضافة قسم جديد وتسميعه في التهيئة والهيكل فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.departmentId || (newEmp.departmentName ? `lookup:${newEmp.departmentName}` : "")}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.startsWith("lookup:")) {
                          setNewEmp({
                            ...newEmp,
                            departmentId: "",
                            departmentName: val.slice(7),
                          });
                          return;
                        }
                        const d = orgUnits.find((u) => u.id === val);
                        setNewEmp({
                          ...newEmp,
                          departmentId: val,
                          departmentName: d?.nameAr || "",
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر القسم...</option>
                      {orgUnits.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nameAr}
                        </option>
                      ))}
                      {basicDataState.basicLookups.departments
                        .filter(
                          (lk) =>
                            !orgUnits.some(
                              (u) => u.nameAr.trim().toLowerCase() === lk.nameAr.trim().toLowerCase(),
                            ),
                        )
                        .map((lk) => (
                          <option key={lk.id} value={`lookup:${lk.nameAr}`}>
                            {lk.nameAr}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">القطاع</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("sectors", "القطاع", "sector")}
                        title="إضافة قطاع جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.sector}
                      onChange={(e) => setNewEmp({ ...newEmp, sector: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر القطاع من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.sectors.map((d) => d.nameAr),
                          ...(newEmp.sector ? [newEmp.sector] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">المستوى الوظيفي / الدرجة</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("jobLevels", "المستوى الوظيفي", "jobGrade")
                        }
                        title="إضافة مستوى وظيفي جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.jobGrade}
                      onChange={(e) => setNewEmp({ ...newEmp, jobGrade: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر المستوى الوظيفي...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.jobLevels.map((d) => d.nameAr),
                          ...(newEmp.jobGrade ? [newEmp.jobGrade] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">المدير المباشر</label>
                    <select
                      value={newEmp.managerId}
                      onChange={(e) => setNewEmp({ ...newEmp, managerId: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">بدون مدير مباشر / اختر...</option>
                      {directoryEmployees.map((mgr) => (
                        <option key={mgr.id} value={mgr.id}>
                          {mgr.firstNameAr} {mgr.lastNameAr} ({mgr.employeeNo})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">جدول الدوام (الوردية)</label>
                    <select
                      value={newEmp.shiftId}
                      onChange={(e) => setNewEmp({ ...newEmp, shiftId: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">الدوام الرسمي الافتراضي (08:00 - 16:00)</option>
                      {(shifts || []).map((sh) => (
                        <option key={sh.id} value={sh.id}>
                          {sh.nameAr} ({sh.startTime} - {sh.endTime})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">الوظيفة الحالية</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("currentJobs", "الوظيفة الحالية", "currentRoleName")
                        }
                        title="إضافة وظيفة حالية جديدة للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.currentRoleName}
                      onChange={(e) => setNewEmp({ ...newEmp, currentRoleName: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر الوظيفة الحالية من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.currentJobs.map((d) => d.nameAr),
                          ...(newEmp.currentRoleName ? [newEmp.currentRoleName] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">التخصص المهني</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("specialties", "التخصص المهني", "specialization")
                        }
                        title="إضافة تخصص مهني جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.specialization}
                      onChange={(e) => setNewEmp({ ...newEmp, specialization: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر التخصص من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.specialties.map((d) => d.nameAr),
                          ...(newEmp.specialization ? [newEmp.specialization] : []),
                        ]),
                      ).map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">
                        المسمى الوظيفي المعتمد (في العقد) *
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("jobTitles", "المسمى الوظيفي", "jobTitleAr")
                        }
                        title="إضافة مسمى وظيفي جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      list="wizard-job-titles-list"
                      value={newEmp.jobTitleAr}
                      onChange={(e) => setNewEmp({ ...newEmp, jobTitleAr: e.target.value })}
                      placeholder="اختر من التهيئة أو اكتب المسمى الوظيفي..."
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <datalist id="wizard-job-titles-list">
                      {basicDataState.basicLookups.jobTitles.map((jt) => (
                        <option key={jt.id} value={jt.nameAr} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Subsection 3: التواريخ الوظيفية واحتساب الإجازة */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-primary" />
                  ثالثاً: التواريخ الوظيفية واحتساب الإجازة السنوية
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">تاريخ الميلاد</label>
                    <input
                      type="date"
                      dir="ltr"
                      value={newEmp.birthDate}
                      onChange={(e) => setNewEmp({ ...newEmp, birthDate: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">تاريخ التعيين *</label>
                    <input
                      type="date"
                      dir="ltr"
                      aria-label="تاريخ التعيين" aria-required="true"
                      value={newEmp.hireDate}
                      onChange={(e) => {
                        const selectedDate = e.target.value;
                        setNewEmp({
                          ...newEmp,
                          hireDate: selectedDate,
                          joiningDate: selectedDate,
                          contractStartDate: selectedDate,
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">تاريخ مباشرة العمل الفعلي</label>
                      {newEmp.hireDate && newEmp.joiningDate === newEmp.hireDate && (
                        <span className="text-[10px] font-bold text-emerald-600">متزامن</span>
                      )}
                    </div>
                    <input
                      type="date"
                      dir="ltr"
                      value={newEmp.joiningDate}
                      onChange={(e) => setNewEmp({ ...newEmp, joiningDate: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">آلية احتساب الإجازة السنوية</label>
                    <select
                      value={newEmp.annualLeaveCalculation}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, annualLeaveCalculation: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="من تاريخ المباشرة">من تاريخ مباشرة العمل</option>
                      <option value="من تاريخ التعيين">من تاريخ التعيين في العقد</option>
                      <option value="حسب السنة الميلادية">حسب السنة الميلادية</option>
                      <option value="استحقاق شهري تراكمي (21 يوماً)">استحقاق شهري تراكمي (21 يوماً)</option>
                      <option value="استحقاق شهري تراكمي (30 يوماً)">استحقاق شهري تراكمي (30 يوماً)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Subsection 4: بيانات الخبرة العملية والمؤهل وفترة التجربة */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-primary" />
                  رابعاً: الخبرة العملية، فترة التجربة، والمؤهل الدراسي
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">مدة الخبرة السابقة (بالسنوات)</label>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={newEmp.experienceYears}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, experienceYears: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">فترة التجربة (بالأيام)</label>
                      <span className="text-[10px] font-semibold text-muted-foreground">اختياري</span>
                    </div>
                    <select
                      value={newEmp.probationDays}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, probationDays: Number(e.target.value) })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value={0}>بدون فترة تجربة (اختياري)</option>
                      <option value={30}>30 يوماً</option>
                      <option value={60}>60 يوماً</option>
                      <option value={90}>90 يوماً (القياسية)</option>
                      <option value={180}>180 يوماً (الحد الأقصى نظاماً)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">تاريخ دخول المملكة</label>
                    <input
                      type="date"
                      value={newEmp.kingdomEntryDate}
                      onChange={(e) => setNewEmp({ ...newEmp, kingdomEntryDate: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">آخر مؤهل دراسي</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup(
                            "qualifications",
                            "المؤهل الدراسي",
                            "highestQualification",
                          )
                        }
                        title="إضافة مؤهل دراسي جديد للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.highestQualification}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, highestQualification: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر المؤهل الدراسي من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.qualifications.map((q) => q.nameAr),
                          "دكتوراه",
                          "ماجستير",
                          "بكالوريوس",
                          "دبلوم عالي",
                          "دبلوم متوسط",
                          "ثانوية عامة",
                          ...(newEmp.highestQualification ? [newEmp.highestQualification] : []),
                        ]),
                      ).map((qual) => (
                        <option key={qual} value={qual}>
                          {qual}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 2: بيانات التواصل والعناوين (Contact & Addresses) */}
          {/* ================================================================= */}
          {wizardStep === 2 && (
            <div className="space-y-4 py-3 text-xs">
              {/* أولاً: قنوات التواصل الأساسية (الجوال والبريد الإلكتروني) */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-primary" />
                  أولاً: قنوات التواصل الأساسية (الجوال والبريد الإلكتروني)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">رقم الجوال الأساسي *</label>
                    <input
                      type="text"
                      value={newEmp.phone}
                      onChange={(e) => setNewEmp({ ...newEmp, phone: e.target.value })}
                      placeholder="+966 5X XXX XXXX"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">جوال إضافي / واتساب</label>
                    <input
                      type="text"
                      value={newEmp.secondaryPhone}
                      onChange={(e) => setNewEmp({ ...newEmp, secondaryPhone: e.target.value })}
                      placeholder="+966 5X XXX XXXX"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">هاتف العمل / التحويلة</label>
                    <input
                      type="text"
                      value={newEmp.workPhone}
                      onChange={(e) => setNewEmp({ ...newEmp, workPhone: e.target.value })}
                      placeholder="تحويلة 104 أو رقم مباشر"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">البريد الإلكتروني المستخدم في النظام *</label>
                    <input
                      type="email"
                      aria-label="البريد الإلكتروني المستخدم في النظام"
                      aria-required="true"
                      value={newEmp.email}
                      onChange={(e) => setNewEmp({ ...newEmp, email: e.target.value })}
                      placeholder="employee@company.com"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">البريد الإلكتروني الشخصي</label>
                    <input
                      type="email"
                      value={newEmp.personalEmail}
                      onChange={(e) => setNewEmp({ ...newEmp, personalEmail: e.target.value })}
                      placeholder="personal@gmail.com"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">مكان الميلاد</label>
                    <input
                      type="text"
                      value={newEmp.birthPlace}
                      onChange={(e) => setNewEmp({ ...newEmp, birthPlace: e.target.value })}
                      placeholder="مثال: الرياض / جدة / القاهرة"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>

              {/* ثانياً: العنوان الوطني (سبل — Saudi National Address) */}
              <div className="rounded-2xl border border-primary/25 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-primary" />
                      ثانياً: العنوان الوطني (سبل — Saudi National Address)
                    </h4>
                    {newEmp.shortNationalAddress &&
                      /^[A-Z]{4}\d{4}$/.test(newEmp.shortNationalAddress.trim()) && (
                        <Badge
                          variant="outline"
                          className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-400"
                        >
                          عنوان مختصر مطابق لسبل
                        </Badge>
                      )}
                  </div>

                  {/* إرفاق شهادة العنوان الوطني للتعبئة التلقائية */}
                  <div className="flex items-center gap-2">
                    <input
                      ref={nationalAddressDocInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void extractNationalAddressFromFile(file);
                        e.target.value = "";
                      }}
                    />
                    {nationalAddressDocFile ? (
                      <div className="inline-flex items-center gap-1.5 h-8 rounded-full border border-emerald-300 bg-emerald-500/10 px-3 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        <Paperclip className="h-3.5 w-3.5 shrink-0" />
                        <span className="max-w-[180px] truncate">{nationalAddressDocFile.name}</span>
                        <button
                          type="button"
                          onClick={() => setNationalAddressDocFile(null)}
                          title="إزالة مرفق العنوان الوطني"
                          className="h-5 w-5 rounded-full inline-flex items-center justify-center text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => nationalAddressDocInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full border border-dashed border-primary/50 bg-primary/5 hover:bg-primary/10 text-primary font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        إرفاق شهادة العنوان الوطني (تعبئة تلقائية)
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">العنوان الوطني المختصر</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={newEmp.shortNationalAddress}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, shortNationalAddress: e.target.value.toUpperCase() })
                      }
                      placeholder="مثال: RRRD2929"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono uppercase focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">المدينة</label>
                    <input
                      type="text"
                      value={newEmp.city}
                      onChange={(e) => setNewEmp({ ...newEmp, city: e.target.value })}
                      placeholder="مثال: الرياض"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الحي</label>
                    <input
                      type="text"
                      value={newEmp.district}
                      onChange={(e) => setNewEmp({ ...newEmp, district: e.target.value })}
                      placeholder="مثال: حي العليا"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الشارع</label>
                    <input
                      type="text"
                      value={newEmp.street}
                      onChange={(e) => setNewEmp({ ...newEmp, street: e.target.value })}
                      placeholder="مثال: طريق الملك فهد"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">رقم المبنى (4 أرقام)</label>
                    <input
                      type="text"
                      maxLength={4}
                      value={newEmp.buildingNo}
                      onChange={(e) => setNewEmp({ ...newEmp, buildingNo: e.target.value })}
                      placeholder="2929"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الرمز البريدي (5 أرقام)</label>
                    <input
                      type="text"
                      maxLength={5}
                      value={newEmp.postalCode}
                      onChange={(e) => setNewEmp({ ...newEmp, postalCode: e.target.value })}
                      placeholder="12214"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">الرقم الإضافي (4 أرقام)</label>
                    <input
                      type="text"
                      maxLength={4}
                      value={newEmp.additionalNo}
                      onChange={(e) => setNewEmp({ ...newEmp, additionalNo: e.target.value })}
                      placeholder="8118"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">رقم الوحدة / علامة مميزة</label>
                    <input
                      type="text"
                      value={newEmp.currentResidenceAddress}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, currentResidenceAddress: e.target.value })
                      }
                      placeholder="شقة / دور / علامة إضافية"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>

              {/* ثالثاً: جهة اتصال الطوارئ وعنوان البلد الأم (اختياري) */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Building className="h-4 w-4 text-primary" />
                  ثالثاً: جهة اتصال الطوارئ وعنوان البلد الأم (اختياري)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">اسم جهة اتصال الطوارئ</label>
                    <input
                      type="text"
                      value={newEmp.emergencyContactName}
                      onChange={(e) => setNewEmp({ ...newEmp, emergencyContactName: e.target.value })}
                      placeholder="الاسم الثلاثي"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">صلة القرابة</label>
                    <input
                      type="text"
                      value={newEmp.emergencyContactRelation}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, emergencyContactRelation: e.target.value })
                      }
                      placeholder="أب / أخ / زوجة / قريب"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">رقم جوال الطوارئ</label>
                    <input
                      type="text"
                      value={newEmp.emergencyContactPhone}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, emergencyContactPhone: e.target.value })
                      }
                      placeholder="+966 5X XXX XXXX"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end pt-2 border-t border-border/50">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">البلد الأم (الدولة)</label>
                      <button
                        type="button"
                        onClick={() => openQuickAddLookup("countries", "الدولة", "homeCountry")}
                        title="إضافة دولة جديدة للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      list="wizard-countries-list"
                      value={newEmp.homeCountry}
                      onChange={(e) => setNewEmp({ ...newEmp, homeCountry: e.target.value })}
                      placeholder="اختر من التهيئة أو اكتب الدولة..."
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <datalist id="wizard-countries-list">
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.countries.map((c) => c.nameAr),
                          "المملكة العربية السعودية",
                          "مصر",
                          "الأردن",
                          "سوريا",
                          "السودان",
                        ]),
                      ).map((country) => (
                        <option key={country} value={country} />
                      ))}
                    </datalist>
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">مدينة البلد الأم</label>
                    <input
                      type="text"
                      value={newEmp.homeCity}
                      onChange={(e) => setNewEmp({ ...newEmp, homeCity: e.target.value })}
                      placeholder="مثال: القاهرة / عمّان"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">العنوان التفصيلي في البلد الأم</label>
                    <input
                      type="text"
                      value={newEmp.homeDetailedAddress}
                      onChange={(e) => setNewEmp({ ...newEmp, homeDetailedAddress: e.target.value })}
                      placeholder="المحافظة - الشارع - رقم العقار"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">هاتف التواصل في البلد الأم</label>
                    <input
                      type="text"
                      value={newEmp.homePhone}
                      onChange={(e) => setNewEmp({ ...newEmp, homePhone: e.target.value })}
                      placeholder="00201XXXXXXXXX"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 5: الراتب وبيانات الصرف (Financial Information) */}
          {/* ================================================================= */}
          {wizardStep === 5 && (
            <div className="space-y-4 py-3 text-xs">
              {/* الراتب الأساسي والفئة الوظيفية واسم الكفيل */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <CreditCard className="h-4 w-4 text-primary" />
                  أولاً: الراتب الأساسي، البدلات القياسية، الفئة الوظيفية، والكفيل
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">الراتب الأساسي (ر.س) *</label>
                    <input
                      type="number"
                      min={0}
                      value={newEmp.basicSalary}
                      onChange={(e) => {
                        const b = Math.max(0, Number(e.target.value));
                        const h = Math.round(b * 0.25);
                        const tr = Math.round(b * 0.1);
                        setNewEmp({
                          ...newEmp,
                          basicSalary: b,
                          housingAllowance: h,
                          transportAllowance: tr,
                          totalSalary: b + h + tr,
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">بدل السكن (ر.س)</label>
                    <input
                      type="number"
                      min={0}
                      value={newEmp.housingAllowance}
                      onChange={(e) => {
                        const h = Math.max(0, Number(e.target.value));
                        setNewEmp({
                          ...newEmp,
                          housingAllowance: h,
                          totalSalary: Number(newEmp.basicSalary) + h + Number(newEmp.transportAllowance),
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">بدل النقل (ر.س)</label>
                    <input
                      type="number"
                      min={0}
                      value={newEmp.transportAllowance}
                      onChange={(e) => {
                        const tr = Math.max(0, Number(e.target.value));
                        setNewEmp({
                          ...newEmp,
                          transportAllowance: tr,
                          totalSalary: Number(newEmp.basicSalary) + Number(newEmp.housingAllowance) + tr,
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between h-5 gap-1">
                      <label className="font-bold text-foreground">الفئة الوظيفية المالية</label>
                      <button
                        type="button"
                        onClick={() =>
                          openQuickAddLookup("jobCategories", "الفئة الوظيفية", "jobCategory")
                        }
                        title="إضافة فئة وظيفية جديدة للتهيئة فوراً"
                        className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={newEmp.jobCategory}
                      onChange={(e) => setNewEmp({ ...newEmp, jobCategory: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="">اختر الفئة من التهيئة...</option>
                      {Array.from(
                        new Set([
                          ...basicDataState.basicLookups.jobCategories.map((c) => c.nameAr),
                          ...(newEmp.jobCategory ? [newEmp.jobCategory] : []),
                        ]),
                      ).map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">اسم الكفيل / المنشأة الكفيلة</label>
                    <input
                      type="text"
                      list="wizard-sponsors-list"
                      value={newEmp.sponsorName}
                      onChange={(e) => setNewEmp({ ...newEmp, sponsorName: e.target.value })}
                      placeholder="اختر من تهيئة الكفلاء أو اكتب الاسم..."
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    <datalist id="wizard-sponsors-list">
                      {Array.from(
                        new Set([
                          ...basicDataState.sponsors
                            .filter((s) => s.isActive)
                            .map((s) => s.nameAr),
                          ...(company?.legalNameAr ? [company.legalNameAr] : []),
                        ]),
                      ).map((sp) => (
                        <option key={sp} value={sp} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* طريقة القبض وتفاصيل البنك وقفل البيانات البنكية */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <Building className="h-4 w-4 text-primary" />
                    ثانياً: طريقة صرف الراتب والبيانات البنكية (حماية الأجور WPS)
                  </h4>
                  <label className="inline-flex items-center gap-2 text-[11px] font-bold text-amber-700 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-xl cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newEmp.lockBankData}
                      onChange={(e) => setNewEmp({ ...newEmp, lockBankData: e.target.checked })}
                      className="rounded accent-amber-600 h-3.5 w-3.5"
                    />
                    <span>حظر تعديل البيانات البنكية بعد الحفظ</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block h-5 leading-5 font-bold text-foreground">طريقة القبض *</label>
                    <select
                      value={newEmp.paymentMethod}
                      onChange={(e) =>
                        setNewEmp({
                          ...newEmp,
                          paymentMethod: e.target.value as "cash" | "bank" | "exchange",
                        })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="bank">تحويل بنكي (مدد / WPS)</option>
                      <option value="cash">نقدي (Cash)</option>
                      <option value="exchange">صرافة / حوالة مالية</option>
                    </select>
                  </div>

                  {newEmp.paymentMethod === "bank" && (
                    <>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between h-5 gap-1">
                          <label className="font-bold text-foreground">اسم البنك المعتمد</label>
                          <button
                            type="button"
                            onClick={() => openQuickAddLookup("banks", "البنك", "bankName")}
                            title="إضافة بنك جديد للتهيئة فوراً"
                            className="h-5 w-5 rounded-md bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <select
                          value={newEmp.bankName}
                          onChange={(e) => setNewEmp({ ...newEmp, bankName: e.target.value })}
                          className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                        >
                          <option value="">اختر البنك من التهيئة...</option>
                          {Array.from(
                            new Set([
                              ...basicDataState.basicLookups.banks.map((b) => b.nameAr),
                              ...(newEmp.bankName ? [newEmp.bankName] : []),
                            ]),
                          ).map((bankName) => (
                            <option key={bankName} value={bankName}>
                              {bankName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block h-5 leading-5 font-bold text-foreground">حالة عمولة التحويل البنكي</label>
                        <select
                          value={newEmp.bankCommissionStatus}
                          onChange={(e) =>
                            setNewEmp({
                              ...newEmp,
                              bankCommissionStatus: e.target.value as "deducted" | "not_deducted",
                            })
                          }
                          className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                        >
                          <option value="not_deducted">لا تخصم العمولة من الموظف</option>
                          <option value="deducted">تخصم العمولة من الموظف</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block h-5 leading-5 font-bold text-foreground">رقم الحساب البنكي</label>
                        <input
                          type="text"
                          dir="ltr"
                          value={newEmp.bankAccountNumber}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, bankAccountNumber: e.target.value })
                          }
                          placeholder="رقم الحساب المحلي"
                          className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block h-5 leading-5 font-bold text-foreground">رقم الآيبان (IBAN)</label>
                        <input
                          type="text"
                          value={newEmp.iban}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, iban: e.target.value.toUpperCase() })
                          }
                          placeholder="SA00 0000 0000 0000 0000 0000"
                          className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono uppercase focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* الاستحقاقات والاستقطاعات الديناميكية */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* الاستحقاقات الإضافية */}
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.03] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-emerald-700 text-xs">
                      ثالثاً: الاستحقاقات والبدلات الإضافية
                    </h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setNewEmp({
                          ...newEmp,
                          customAllowances: [
                            ...newEmp.customAllowances,
                            { id: `alw-${Date.now()}`, name: "بدل طبيعة عمل", amount: 500 },
                          ],
                        })
                      }
                      className="h-7 rounded-xl text-[11px] font-bold border-emerald-500/40 text-emerald-700 hover:bg-emerald-500/10"
                    >
                      + إضافة استحقاق
                    </Button>
                  </div>
                  {newEmp.customAllowances.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground py-2">
                      لا توجد بدلات إضافية غير السكن والنقل. اضغط «+ إضافة استحقاق» لإدراج بدل جديد.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {newEmp.customAllowances.map((item, idx) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...newEmp.customAllowances];
                              next[idx] = { ...item, name: e.target.value };
                              setNewEmp({ ...newEmp, customAllowances: next });
                            }}
                            placeholder="مسمى الاستحقاق"
                            className="flex-1 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-semibold"
                          />
                          <input
                            type="number"
                            value={item.amount}
                            onChange={(e) => {
                              const next = [...newEmp.customAllowances];
                              next[idx] = { ...item, amount: Math.max(0, Number(e.target.value)) };
                              setNewEmp({ ...newEmp, customAllowances: next });
                            }}
                            placeholder="المبلغ"
                            className="w-28 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-mono font-bold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNewEmp({
                                ...newEmp,
                                customAllowances: newEmp.customAllowances.filter(
                                  (_, i) => i !== idx,
                                ),
                              })
                            }
                            className="h-9 w-9 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center hover:bg-rose-500/20"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* الاستقطاعات الشهرية */}
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.03] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-rose-700 text-xs">
                      رابعاً: الاستقطاعات والحسميات الثابتة
                    </h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setNewEmp({
                          ...newEmp,
                          customDeductions: [
                            ...newEmp.customDeductions,
                            { id: `ded-${Date.now()}`, name: "تأمينات / قسط سلفة", amount: 250 },
                          ],
                        })
                      }
                      className="h-7 rounded-xl text-[11px] font-bold border-rose-500/40 text-rose-700 hover:bg-rose-500/10"
                    >
                      + إضافة استقطاع
                    </Button>
                  </div>
                  {newEmp.customDeductions.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground py-2">
                      لا توجد استقطاعات ثابتة مسجلة. اضغط «+ إضافة استقطاع» لإدراج حسم شهري.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {newEmp.customDeductions.map((item, idx) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => {
                              const next = [...newEmp.customDeductions];
                              next[idx] = { ...item, name: e.target.value };
                              setNewEmp({ ...newEmp, customDeductions: next });
                            }}
                            placeholder="مسمى الاستقطاع"
                            className="flex-1 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-semibold"
                          />
                          <input
                            type="number"
                            value={item.amount}
                            onChange={(e) => {
                              const next = [...newEmp.customDeductions];
                              next[idx] = { ...item, amount: Math.max(0, Number(e.target.value)) };
                              setNewEmp({ ...newEmp, customDeductions: next });
                            }}
                            placeholder="المبلغ"
                            className="w-28 h-9 rounded-xl border border-border/80 bg-card px-2.5 text-xs font-mono font-bold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNewEmp({
                                ...newEmp,
                                customDeductions: newEmp.customDeductions.filter(
                                  (_, i) => i !== idx,
                                ),
                              })
                            }
                            className="h-9 w-9 rounded-xl bg-rose-500/10 text-rose-600 flex items-center justify-center hover:bg-rose-500/20"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* ملخص صافي الراتب الفوري */}
              <div className="rounded-2xl bg-primary/5 border border-primary/20 p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <span className="text-[11px] text-muted-foreground font-bold block">
                    صافي الراتب الشهري الإجمالي (شامل البدلات ناقص الاستقطاعات)
                  </span>
                  <span className="text-xs font-semibold text-foreground">
                    أساسي: {Number(newEmp.basicSalary || 0).toLocaleString()} ر.س + سكن ونقل:{" "}
                    {(
                      Number(newEmp.housingAllowance || 0) + Number(newEmp.transportAllowance || 0)
                    ).toLocaleString()}{" "}
                    ر.س
                  </span>
                </div>
                <div className="text-xl font-black font-mono text-primary">
                  {Math.max(
                    0,
                    Number(newEmp.basicSalary || 0) +
                      Number(newEmp.housingAllowance || 0) +
                      Number(newEmp.transportAllowance || 0) +
                      newEmp.customAllowances.reduce((a, c) => a + (Number(c.amount) || 0), 0) -
                      newEmp.customDeductions.reduce((a, c) => a + (Number(c.amount) || 0), 0),
                  ).toLocaleString()}{" "}
                  ر.س
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* STEP 4: العقد والدوام (Contracts & Work Schedule) */}
          {/* ================================================================= */}
          {wizardStep === 4 && (
            <div className="space-y-4 py-3 text-xs">
              {/* أولاً: تفاصيل العقد وربطه بالإجازات وتاريخ النهاية */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-primary" />
                    أولاً: تفاصيل العقد الأساسية وربط الإجازات السنوية
                  </h4>
                  {newEmp.contractDurationType === "ajeer" && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-bold bg-amber-500/10 text-amber-700 border-amber-400"
                    >
                      نظام أجير: لا يستحق إجازات سنوية
                    </Badge>
                  )}
                  {isNonSaudiNewEmp && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-400"
                    >
                      المادة 37 (نظام العمل / قوى): عقد غير السعودي محدد المدة نظاماً (سنة متجددة تلقائياً)
                    </Badge>
                  )}
                  {newEmp.contractDurationType === "indefinite" && !isNonSaudiNewEmp && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-bold bg-blue-500/10 text-blue-700 border-blue-400"
                    >
                      عقد غير محدد المدة: بدون تاريخ نهاية
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">نوع العقد (حسب التهيئة) *</label>
                    <select
                      value={
                        isNonSaudiNewEmp && newEmp.contractDurationType === "indefinite"
                          ? "fixed_term"
                          : newEmp.contractDurationType
                      }
                      onChange={(e) => {
                        const rawDur = e.target.value as
                          | "fixed_term"
                          | "indefinite"
                          | "ajeer"
                          | "part_time"
                          | "seasonal";
                        if (isNonSaudiNewEmp && rawDur === "indefinite") {
                          toast.warning(
                            "وفق المادة 37 من نظام العمل السعودي ومنصة قوى، عقود غير السعوديين محددة المدة نظاماً وتم ضبطها على عقد محدد المدة متجدد تلقائياً.",
                          );
                        }
                        const dur =
                          isNonSaudiNewEmp && rawDur === "indefinite" ? "fixed_term" : rawDur;
                        const resolvedEndDate =
                          dur === "indefinite"
                            ? ""
                            : newEmp.contractEndDate ||
                              (isNonSaudiNewEmp
                                ? computeFixedTermOneYearEndDate(
                                    newEmp.contractStartDate || newEmp.hireDate,
                                  )
                                : "");
                        const shouldAutoPopulateContractNo =
                          !newEmp.qiwaContractNo.trim() ||
                          /^(QW-|AJR-)/i.test(newEmp.qiwaContractNo.trim());
                        const autoContractNo = shouldAutoPopulateContractNo
                          ? generateUnifiedContractNo(dur)
                          : newEmp.qiwaContractNo;
                        setNewEmp({
                          ...newEmp,
                          contractDurationType: dur,
                          qiwaContractNo: autoContractNo,
                          contractType:
                            dur === "ajeer"
                              ? "contractor"
                              : dur === "part_time"
                                ? "part_time"
                                : "full_time",
                          contractEndDate: resolvedEndDate,
                          contractAutoRenew:
                            dur === "indefinite"
                              ? false
                              : isNonSaudiNewEmp
                                ? true
                                : newEmp.contractAutoRenew,
                          contractAnnualLeaveDays:
                            dur === "ajeer" ? 0 : newEmp.contractAnnualLeaveDays || 21,
                          annualLeavePolicy:
                            dur === "ajeer"
                              ? "غير متاح (عقد أجير بدون إجازة سنوية)"
                              : "لائحة العمل القياسية (21 يوماً)",
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="fixed_term">عقد محدد المدة</option>
                      <option value="indefinite" disabled={isNonSaudiNewEmp}>
                        {isNonSaudiNewEmp
                          ? "عقد غير محدد المدة (محظور لغير السعوديين — المادة 37)"
                          : "عقد غير محدد المدة"}
                      </option>
                      <option value="ajeer">عقد أجير (Ajeer)</option>
                      <option value="part_time">عقد دوام جزئي</option>
                      <option value="seasonal">عقد عمل موسمي</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <label className="font-bold text-foreground">رقم العقد الموحد (قوى)</label>
                      <button
                        type="button"
                        onClick={() => {
                          const generated = generateUnifiedContractNo(newEmp.contractDurationType);
                          setNewEmp((prev) => ({
                            ...prev,
                            qiwaContractNo: generated,
                            contractStartDate: prev.contractStartDate || prev.hireDate,
                            contractEndDate:
                              prev.contractDurationType === "indefinite"
                                ? ""
                                : prev.contractEndDate ||
                                  computeFixedTermOneYearEndDate(
                                    prev.contractStartDate || prev.hireDate,
                                  ),
                          }));
                          toast.success(`تم استرداد وتوليد رقم العقد الموحد: ${generated}`);
                        }}
                        className="text-[10px] font-bold text-primary hover:underline cursor-pointer"
                      >
                        توليد / استرداد
                      </button>
                    </div>
                    <input
                      type="text"
                      value={newEmp.qiwaContractNo}
                      onChange={(e) => setNewEmp({ ...newEmp, qiwaContractNo: e.target.value })}
                      placeholder="مثال: QW-FT-2026-98412"
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">تاريخ بداية العقد *</label>
                    <input
                      type="date"
                      value={newEmp.contractStartDate || newEmp.hireDate}
                      onChange={(e) => setNewEmp({ ...newEmp, contractStartDate: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">
                      تاريخ نهاية العقد{" "}
                      {newEmp.contractDurationType === "indefinite" && "(غير متاح)"}
                    </label>
                    <input
                      type="date"
                      disabled={newEmp.contractDurationType === "indefinite"}
                      value={
                        newEmp.contractDurationType === "indefinite" ? "" : newEmp.contractEndDate
                      }
                      onChange={(e) => setNewEmp({ ...newEmp, contractEndDate: e.target.value })}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono disabled:opacity-50 disabled:cursor-not-allowed focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">
                      لائحة الإجازة السنوية (من لائحة النظام — م109){" "}
                      {newEmp.contractDurationType === "ajeer" && "(محظور لأجير)"}
                    </label>
                    {(() => {
                      const wizardLeaveOptions = buildContractLeavePolicyCatalog({
                        leaveTypes,
                        contractDurationType: newEmp.contractDurationType,
                        totalServiceYears: Number(newEmp.experienceYears || 0),
                      });
                      const currentOpt =
                        wizardLeaveOptions.find(
                          (o) =>
                            o.shortLabelAr === newEmp.annualLeavePolicy ||
                            o.daysPerYear === Number(newEmp.contractAnnualLeaveDays ?? 21),
                        ) ?? wizardLeaveOptions[0];
                      return (
                        <select
                          data-testid="wizard-annual-leave-policy-select"
                          disabled={newEmp.contractDurationType === "ajeer"}
                          value={currentOpt?.id || ""}
                          onChange={(e) => {
                            const chosen = wizardLeaveOptions.find((o) => o.id === e.target.value);
                            if (chosen) {
                              setNewEmp({
                                ...newEmp,
                                contractAnnualLeaveDays: chosen.daysPerYear,
                                annualLeavePolicy: chosen.shortLabelAr,
                              });
                            }
                          }}
                          className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold disabled:opacity-50 disabled:cursor-not-allowed focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                        >
                          {wizardLeaveOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.labelAr}
                              {opt.isRecommended ? " ★ موصى به" : ""}
                            </option>
                          ))}
                        </select>
                      );
                    })()}
                  </div>
                </div>
              </div>

              {/* ثانياً وثالثاً: تنظيم أوقات العمل وتنظيم الإجازات والراحة الأسبوعية */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-primary" />
                  ثانياً وثالثاً: تنظيم أوقات العمل والربط التلقائي لأيام الراحة الأسبوعية
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">نوع الدوام</label>
                    <select
                      value={newEmp.contractWorkPattern}
                      onChange={(e) => {
                        const pat = e.target.value as
                          | "full_time"
                          | "part_time"
                          | "remote"
                          | "voluntary";
                        setNewEmp({
                          ...newEmp,
                          contractWorkPattern: pat,
                          workType: pat === "remote" ? "remote" : "on_site",
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="full_time">دوام كلي</option>
                      <option value="part_time">دوام جزئي</option>
                      <option value="remote">عمل عن بعد</option>
                      <option value="voluntary">عمل تطوعي</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">نطاق نظام العمل</label>
                    <select
                      value={newEmp.workJurisdiction}
                      onChange={(e) =>
                        setNewEmp({
                          ...newEmp,
                          workJurisdiction: e.target.value as "inside_kingdom" | "outside_kingdom",
                        })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="inside_kingdom">نظام العمل داخل المملكة</option>
                      <option value="outside_kingdom">خارج المملكة</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">أيام العمل الأسبوعية</label>
                    <select
                      value={newEmp.weeklyWorkDays}
                      onChange={(e) => {
                        const workDays = Math.min(7, Math.max(1, Number(e.target.value)));
                        setNewEmp({
                          ...newEmp,
                          weeklyWorkDays: workDays,
                          weeklyRestDays: Math.max(0, 7 - workDays),
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value={5}>5 أيام عمل أسبوعياً</option>
                      <option value={6}>6 أيام عمل أسبوعياً</option>
                      <option value={4}>4 أيام عمل أسبوعياً</option>
                      <option value={3}>3 أيام عمل أسبوعياً</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-emerald-700">
                      أيام الراحة الأسبوعية (تلقائي)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={`${Math.max(0, 7 - Number(newEmp.weeklyWorkDays || 5))} أيام راحة أسبوعية`}
                      className="w-full h-10 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-800 px-3 font-bold"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">معيار ساعات العمل</label>
                    <select
                      value={newEmp.workHoursStandard}
                      onChange={(e) => {
                        const std = e.target.value as "daily" | "weekly";
                        setNewEmp({
                          ...newEmp,
                          workHoursStandard: std,
                          standardWorkHoursCount: std === "daily" ? 8 : 40,
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="daily">يومي</option>
                      <option value="weekly">أسبوعي</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">
                      عدد الساعات ({newEmp.workHoursStandard === "daily" ? "يومياً" : "أسبوعياً"})
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={newEmp.standardWorkHoursCount}
                      onChange={(e) =>
                        setNewEmp({
                          ...newEmp,
                          standardWorkHoursCount: Math.max(1, Number(e.target.value)),
                        })
                      }
                      className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>

              {/* رابعاً: بنود العقد (منصة قوى) ومرفق العقد والتجديد التلقائي */}
              <div className="rounded-2xl border border-border/70 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-black text-foreground text-xs flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    رابعاً: بنود العقد المعتمدة (منصة قوى) والمرفقات
                  </h4>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const activeCustomClauses = basicDataState.basicLookups.contractClauses
                        .filter((c) => c.isActive !== false)
                        .map((c, idx) =>
                          c.details
                            ? `بند تهيئة (${idx + 1}) - ${c.nameAr}: ${c.details}`
                            : `بند تهيئة (${idx + 1}): ${c.nameAr}`,
                        );
                      setNewEmp({
                        ...newEmp,
                        qiwaContractClauses: [
                          "البند الأول: يلتزم الطرف الثاني (الموظف) بأداء مهام وظيفته بأمانة وإخلاص وفق لوائح العمل المعتمدة في المملكة العربية السعودية ومنصة قوى.",
                          Number(newEmp.probationDays) > 0
                            ? `البند الثاني: يخضع الموظف لفترة تجربة مدتها (${newEmp.probationDays} يوماً) تبدأ من تاريخ المباشرة الفعلية.`
                            : "البند الثاني: لا يخضع الموظف لفترة تجربة بموجب الاتفاق بين الطرفين.",
                          "البند الثالث: يلتزم الطرف الثاني بالحفاظ على سرية المعلومات والبيانات الخاصة بالمنشأة وعدم إفشائها.",
                          `البند الرابع: تحدد أيام الراحة الأسبوعية بـ (${Math.max(0, 7 - Number(newEmp.weeklyWorkDays || 5))} يوم) مدفوعة الأجر.`,
                          ...activeCustomClauses,
                        ].join("\n"),
                      });
                    }}
                    className="h-8 rounded-xl text-[11px] font-bold border-primary/40 text-primary hover:bg-primary/10"
                  >
                    استيراد بنود العقد القياسية من منصة قوى
                  </Button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-foreground">
                      بنود العقد الإضافية والخاصة (تدرج في وثيقة العقد)
                    </label>
                    <textarea
                      rows={4}
                      value={newEmp.qiwaContractClauses}
                      onChange={(e) =>
                        setNewEmp({ ...newEmp, qiwaContractClauses: e.target.value })
                      }
                      placeholder="اكتب بنود العقد أو اضغط «استيراد بنود العقد القياسية من منصة قوى»..."
                      className="w-full rounded-xl border border-border/80 bg-muted/30 p-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="font-bold text-foreground">ملاحظات العقد</label>
                      <textarea
                        rows={2}
                        value={newEmp.contractNotes}
                        onChange={(e) => setNewEmp({ ...newEmp, contractNotes: e.target.value })}
                        placeholder="أي ملاحظات إدارية أو تنظيمية إضافية على العقد..."
                        className="w-full rounded-xl border border-border/80 bg-muted/30 p-2.5 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>

                    {/* مرفق العقد من منصة قوى (مع استخراج تلقائي لرقم العقد) والتجديد التلقائي */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-primary/40 bg-primary/5 text-primary font-bold text-xs cursor-pointer hover:bg-primary/10 transition-colors">
                        <Upload className="h-4 w-4" />
                        <span>
                          {newEmp.contractAttachmentName
                            ? `مرفق قوى: ${newEmp.contractAttachmentName}`
                            : "رفع مرفق العقد من قوى (استرداد تلقائي لرقم العقد)"}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,image/*,.txt,.json,.csv"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            void extractQiwaContractDataFromFile(file);
                          }}
                        />
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newEmp.contractAutoRenew}
                          disabled={newEmp.contractDurationType === "indefinite"}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, contractAutoRenew: e.target.checked })
                          }
                          className="rounded accent-primary h-4 w-4"
                        />
                        <span>تجديد العقد تلقائياً بعد انتهاء مدته</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="sticky -bottom-3 md:-bottom-5 py-2 border-t border-border/80 bg-card flex flex-row flex-wrap gap-2 justify-between items-center w-full z-20 [&_button]:px-2 sm:[&_button]:px-4">
            <div className="flex items-center gap-2">
              {wizardStep > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToWizardStep(wizardStep - 1)}
                  className="rounded-full text-xs font-bold border-border/80 px-4 h-10 cursor-pointer gap-1.5"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>السابق</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  if (creatingRef.current) return;
                  setPausedDraft(true);
                  setIsAddWizardOpen(false);
                  toast.info("المسودة متاحة في هذه الشاشة فقط حتى مغادرتها أو إعادة تحميلها");
                }}
                className="rounded-full text-xs font-bold gap-1.5 border-primary/30 text-primary hover:bg-primary/10 h-10 px-4 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>متابعة لاحقًا</span>
              </Button>
            </div>

            <div className="flex items-center gap-2 mr-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={closeWizard}
                className="rounded-full text-xs font-bold px-4 h-10 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                إلغاء
              </Button>
              {wizardStep < 5 ? (
                <Button
                  size="sm"
                  onClick={() => goToWizardStep(wizardStep + 1)}
                  className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-10 shadow-sm cursor-pointer gap-1.5"
                >
                  <span>التالي (الخطوة {wizardStep + 1})</span>
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={creating || isSaving || !canManage}
                  onClick={handleCreateEmployee}
                  className="rounded-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 h-10 shadow-md cursor-pointer gap-2"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {creating ? "جارٍ الحفظ…" : "حفظ وفتح الملف"}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick-Add Lookup Dialog (syncs immediately with Basic Data Setup & Org Units) */}
      <Dialog open={Boolean(quickAddTarget)} onOpenChange={(open) => !open && setQuickAddTarget(null)}>
        <DialogContent className="max-w-md rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              إضافة {quickAddTarget?.labelAr} جديد
            </DialogTitle>
            <DialogDescription className="text-xs">
              سيُحفظ تلقائياً في «تهيئة البيانات الأساسية» ويُختار مباشرةً في شاشة إضافة الموظف.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <label className="font-bold text-foreground">
                الاسم بالعربية ({quickAddTarget?.labelAr}) *
              </label>
              <input
                type="text"
                autoFocus
                value={quickAddNameAr}
                onChange={(e) => setQuickAddNameAr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleConfirmQuickAddLookup();
                  }
                }}
                placeholder={`اكتب اسم ${quickAddTarget?.labelAr || "العنصر"}...`}
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold text-foreground">الاسم بالإنجليزية (اختياري)</label>
              <input
                type="text"
                value={quickAddNameEn}
                onChange={(e) => setQuickAddNameEn(e.target.value)}
                placeholder="English name (optional)"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQuickAddTarget(null)}
              className="rounded-xl text-xs font-bold px-4 cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={quickAddSaving}
              onClick={() => void handleConfirmQuickAddLookup()}
              className="rounded-xl text-xs font-bold px-5 gap-1.5 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {quickAddSaving ? "جارٍ الحفظ..." : "إضافة وتسميع فوري"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Official Printable PDF Document Modal */}
      {docModalEmployee && (
        <OfficialDocumentModal
          isOpen={!!docModalEmployee}
          onClose={() => setDocModalEmployee(null)}
          employee={docModalEmployee}
          documentType={docModalType}
        />
      )}
    </div>
  );
};
