import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { useAuth } from "../../lib/auth/AuthContext";
import { resolveEmployeeWorkSchedule } from "../../lib/domains/shifts/employee-schedule-resolver";
import {
  buildContractLeavePolicyCatalog,
  getSupportingStatutoryLeaves,
  scanEmployeeContractsForRenewal,
} from "../../lib/domains/employees/contract-renewal-engine";
import { EmployeeWorkScheduleCard } from "../shifts/EmployeeWorkScheduleCard";
import { EmployeeFinancialRegulationsPanel } from "./EmployeeFinancialRegulationsPanel";
import { EmployeeProbationRegulationCard } from "./EmployeeProbationRegulationCard";
import { EmployeeLoansExpensesApprovalsPanel } from "./EmployeeLoansExpensesApprovalsPanel";
import { useBasicDataSetup } from "../../lib/domains/setup/basic-data-setup-store";
import {
  DEFAULT_ASSET_CATEGORIES_AR,
  computeEmployeeFinancialRegulationSummary,
} from "../../lib/domains/employees/employee-regulations-binding";
import {
  evaluateEmployeeProfileHealth,
  type EmployeeProfileTabKey,
  type EmployeeProfileTargetTabKey,
} from "../../lib/domains/employee-profile-health";
import { EmployeeProfileOverviewPanel } from "./EmployeeProfileOverviewPanel";
import { EmployeeExtendedRecordsPanel } from "./EmployeeExtendedRecordsPanel";
import {
  canAccessModule,
  canAccessSetup,
  canEditHrProfile,
  canEditAssignment,
  canEditPayroll,
  canEditBank,
  canChangeLifecycle,
  canManageDocuments,
} from "../../lib/auth/permissions";
import {
  isStorageInDemoMode,
  uploadSecureFile,
  createSignedDownloadUrl,
  deleteStorageFile,
  rollbackUploadedFile,
} from "../../lib/storage/storage-service";
import { useEmployee, useEmployeeAvatar, useChangeEmployeeStatus } from "../../lib/domains/employees";
import { useMyLeaveBalances, findPrimaryAnnualLeaveBalance } from "../../lib/domains/leaves";
import { transliterateArabicName } from "../../lib/utils/arabic-transliteration";
import {
  HR_CARTOON_AVATARS,
  type HrCartoonAvatarCategory,
} from "../../lib/utils/hr-cartoon-avatars";
import {
  HAS_ROLE_DB_REPAIR_SQL,
  getSupabaseSqlEditorUrl,
  subscribeHasRoleRepairRequired,
} from "../../lib/data/db-has-role-repair";
import type {
  Employee,
  EmployeeContractRecord,
  EmployeeEducationRecord,
  EmployeeCertificationRecord,
  ContractType,
  Gender,
  MaritalStatus,
} from "../../types";
import {
  fetchMovementsList,
  fetchEmployeeAssignmentHistoryList,
} from "../../lib/data/movements-repository";
import type { EmployeeMovement, EmployeeAssignmentHistory } from "../../lib/domains/movements";
import { IconSymbol } from "../ui/IconSymbol";
import { OfficialDocumentModal, type DocType } from "../documents/OfficialDocumentModal";
import {
  Users,
  User,
  Mail,
  Phone,
  CreditCard,
  Building,
  Building2,
  Briefcase,
  Calendar,
  FileText,
  DollarSign,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Copy,
  Hash,
  UserCheck,
  Printer,
  Edit,
  Save,
  X,
  Eye,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Download,
  Share2,
  Clock,
  MapPin,
  Award,
  GraduationCap,
  Laptop,
  Home,
  HeartPulse,
  Globe,
  BadgeCheck,
  AlertTriangle,
  Layers,
  ArrowRight,
  UserX,
  Camera,
  Upload,
  Image as ImageIcon,
  Check,
  Plus,
  Trash2,
  GitCommit,
  ChevronLeft,
  RefreshCw,
  LogOut,
  Loader2,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

interface EmployeeFullProfileViewProps {
  employeeId: string;
  onBack: () => void;
}

export const EmployeeFullProfileView: React.FC<EmployeeFullProfileViewProps> = ({
  employeeId,
  onBack,
}) => {
  const navigate = useNavigate();
  const {
    employees,
    orgUnits,
    subsidiaries,
    workLocations,
    shifts,
    company,
    leaveTypes,
    leaveBalances,
    loans,
    expenseCategories,
    approvalChains,
    requests,
    employeeDocs,
    addEmployeeDocument,
    updateEmployee,
    isSaving,
    currentRole,
    language,
    t,
  } = useApp();
  const { user: authUser } = useAuth();

  // Authoritative 360 query (never fall back to employees.find((e) => e.id === employeeId) || null)
  const { employee, isLoading: isEmployeeLoading, refetch: refetchEmployee } = useEmployee(employeeId);
  const { balances: liveEmpLeaveBalances } = useMyLeaveBalances(new Date().getFullYear(), employeeId);
  const { changeStatus } = useChangeEmployeeStatus();
  const { state: basicDataSetupState } = useBasicDataSetup(
    company?.id || employee?.companyId || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  // Edit Mode & Active Tab state
  const [isEditing, setIsEditing] = useState(false);
  const [activeTab, setActiveTab] = useState<EmployeeProfileTabKey>("overview");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<Employee>>({});

  // Inline card editing & structured record modals (Address, Contracts, Education, Certs, Vault)
  const [editingAddressCard, setEditingAddressCard] = useState<
    "national" | "home" | "emergency" | null
  >(null);
  const [isSavingQuickCard, setIsSavingQuickCard] = useState(false);
  const [isEditingContractCard, setIsEditingContractCard] = useState(false);
  const [contractEditFile, setContractEditFile] = useState<File | null>(null);
  const [isNewContractModalOpen, setIsNewContractModalOpen] = useState(false);
  const [contractModalMode, setContractModalMode] = useState<"auto_renewal" | "new_contract">(
    "auto_renewal",
  );
  const [newContractForm, setNewContractForm] = useState({
    qiwaContractNo: "",
    contractDurationType: "fixed_term" as NonNullable<Employee["contractDurationType"]>,
    contractType: "full_time" as ContractType,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    annualLeaveDays: 21,
    annualLeavePolicy: "لائحة العمل القياسية (21 يوماً)",
    annualLeavePolicyId: "",
    annualLeavePolicyCode: "SA_ANNUAL",
    weeklyWorkDays: 5,
    weeklyRestDays: 2,
    standardWorkHoursCount: 8,
    workHoursStandard: "daily" as "daily" | "weekly",
    clauses: "",
    notes: "",
    autoRenew: true,
  });
  const [newContractFile, setNewContractFile] = useState<File | null>(null);
  const [isSubmittingNewContract, setIsSubmittingNewContract] = useState(false);

  const [isAddEducationModalOpen, setIsAddEducationModalOpen] = useState(false);
  const [eduForm, setEduForm] = useState({
    degree: "بكالوريوس",
    major: "",
    institution: "",
    graduationYear: String(new Date().getFullYear()),
    gradeOrGpa: "",
    country: "المملكة العربية السعودية",
  });
  const [eduFile, setEduFile] = useState<File | null>(null);
  const [isSubmittingEdu, setIsSubmittingEdu] = useState(false);

  const [isAddCertModalOpen, setIsAddCertModalOpen] = useState(false);
  const [certForm, setCertForm] = useState({
    title: "",
    issuer: "",
    credentialId: "",
    issueDate: new Date().toISOString().slice(0, 10),
    expiryDate: "",
  });
  const [certFile, setCertFile] = useState<File | null>(null);
  const [isSubmittingCert, setIsSubmittingCert] = useState(false);

  const [newLanguageInput, setNewLanguageInput] = useState("");

  const [isAddVaultDocModalOpen, setIsAddVaultDocModalOpen] = useState(false);
  const [vaultDocForm, setVaultDocForm] = useState({
    title: "",
    category: "qualification",
    docNo: "",
    expiryDate: "",
  });
  const [vaultDocFile, setVaultDocFile] = useState<File | null>(null);
  const [isSubmittingVaultDoc, setIsSubmittingVaultDoc] = useState(false);

  // Asset Assignment Modal state (Linked to «لائحة العهد والوثائق»)
  const [isAddAssetModalOpen, setIsAddAssetModalOpen] = useState(false);
  const [assetForm, setAssetForm] = useState({
    type: DEFAULT_ASSET_CATEGORIES_AR[0] as string,
    name: "",
    serialNo: "",
    assignedDate: new Date().toISOString().slice(0, 10),
    condition: "جديد / ممتاز",
    notes: "",
  });
  const [isSubmittingAsset, setIsSubmittingAsset] = useState(false);

  // Lifecycle Status Change Dialog state
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<"active" | "on_leave" | "suspended" | "terminated">("active");
  const [statusEffectiveDate, setStatusEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [statusReason, setStatusReason] = useState("");
  const [statusTerminationType, setStatusTerminationType] = useState("resignation");
  const [isChangingStatus, setIsChangingStatus] = useState(false);

  // Avatar Changer Modal state
  const [isAvatarModalOpen, setIsAvatarModalOpen] = useState(false);
  const [avatarCategoryFilter, setAvatarCategoryFilter] = useState<"all" | HrCartoonAvatarCategory>("all");
  const [customAvatarUrl, setCustomAvatarUrl] = useState("");
  const [hasRoleRepairError, setHasRoleRepairError] = useState<string | null>(null);
  const [copiedRepairSql, setCopiedRepairSql] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const idDocUploadRef = useRef<HTMLInputElement>(null);
  const [uploadingIdDoc, setUploadingIdDoc] = useState(false);

  const supabaseSqlEditorUrl = useMemo(() => getSupabaseSqlEditorUrl(), []);

  useEffect(() => {
    return subscribeHasRoleRepairRequired((errMsg) => {
      setHasRoleRepairError(errMsg);
    });
  }, []);

  const filteredCartoonAvatars = useMemo(
    () =>
      avatarCategoryFilter === "all"
        ? HR_CARTOON_AVATARS
        : HR_CARTOON_AVATARS.filter((item) => item.category === avatarCategoryFilter),
    [avatarCategoryFilter],
  );

  const handleCopyHasRoleRepairSql = async () => {
    try {
      await navigator.clipboard.writeText(HAS_ROLE_DB_REPAIR_SQL);
      setCopiedRepairSql(true);
      toast.success("تم نسخ كود الإصلاح SQL — الصقه في Supabase SQL Editor واضغط Run مرة واحدة.");
      window.setTimeout(() => setCopiedRepairSql(false), 3000);
    } catch {
      toast.error("تعذر النسخ التلقائي — يمكنك تحديد الكود أدناه ونسخه يدوياً.");
    }
  };

  const latestIdentityDoc = useMemo(() => {
    if (!employee) return null;
    const matches = employeeDocs.filter(
      (d) =>
        d.employeeId === employee.id &&
        (d.type === "national_id" || d.type === "iqama" || d.type === "passport"),
    );
    return matches[0] || null;
  }, [employee, employeeDocs]);

  const handleUploadIdentityDoc = async (file: File) => {
    if (!employee) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("الحد الأقصى لحجم ملف الوثيقة هو 10 ميجابايت");
      return;
    }
    setUploadingIdDoc(true);
    try {
      const idType = formData.identityType || employee.identityType || "national_id";
      const docType: "national_id" | "iqama" | "passport" | "other" =
        idType === "iqama" ? "iqama" : idType === "passport" ? "passport" : idType === "national_id" ? "national_id" : "other";
      const titleAr =
        idType === "iqama"
          ? "صورة الإقامة"
          : idType === "passport"
            ? "صورة جواز السفر"
            : "صورة الهوية الوطنية";
      const titleEn =
        idType === "iqama" ? "Iqama Copy" : idType === "passport" ? "Passport Copy" : "National ID Copy";
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      await addEmployeeDocument(
        {
          employeeId: employee.id,
          type: docType,
          titleAr,
          titleEn,
          documentNumber: formData.nationalIdOrIqama || employee.nationalIdOrIqama || employee.employeeNo,
          expiryDate: formData.nationalIdExpiry || employee.nationalIdExpiry || undefined,
          fileUrl: "",
          fileSize: sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`,
          status: "valid",
        },
        file,
      );
    } finally {
      setUploadingIdDoc(false);
    }
  };

  // Document Modal state
  const [docModalType, setDocModalType] = useState<DocType | null>(null);

  // Employee Career Movements & Lifecycle History
  const [empMovements, setEmpMovements] = useState<EmployeeMovement[]>([]);
  const [empAssignments, setEmpAssignments] = useState<EmployeeAssignmentHistory[]>([]);

  useEffect(() => {
    if (employee?.companyId && employee?.id) {
      Promise.all([
        fetchMovementsList(employee.companyId, { employeeId: employee.id }),
        fetchEmployeeAssignmentHistoryList(employee.companyId, employee.id),
      ])
        .then(([movs, assigns]) => {
          setEmpMovements(movs);
          setEmpAssignments(assigns);
        })
        .catch(() => {});
    }
  }, [employee?.companyId, employee?.id]);

  const resolvedAvatarUrl = useEmployeeAvatar(
    formData.avatarStoragePath || employee?.avatarStoragePath,
    formData.avatarUrl || employee?.avatarUrl,
  );

  // Sync formData when employee changes
  useEffect(() => {
    if (employee) {
      const dynamicYears = employee.hireDate
        ? Math.max(
            0,
            Math.floor(
              (Date.now() - new Date(employee.hireDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25),
            ),
          )
        : (employee.yearsOfService ?? 0);

      setFormData({
        employeeNo: employee.employeeNo || "",
        biometricId: employee.biometricId || "",
        identityType: employee.identityType || "national_id",
        religion: employee.religion || "مسلم",
        birthPlace: employee.birthPlace || "",
        avatarUrl: employee.avatarUrl,
        avatarStoragePath: employee.avatarStoragePath,
        firstNameAr: employee.firstNameAr,
        lastNameAr: employee.lastNameAr,
        firstNameEn: employee.firstNameEn || "",
        lastNameEn: employee.lastNameEn || "",
        nationalIdOrIqama: employee.nationalIdOrIqama,
        nationalIdExpiry: employee.nationalIdExpiry || "",
        passportNo: employee.passportNo || "",
        passportExpiry: employee.passportExpiry || "",
        nationality: employee.nationality,
        birthDate: employee.birthDate,
        gender: employee.gender,
        maritalStatus: employee.maritalStatus,
        bloodType: employee.bloodType || "",
        dependentsCount: employee.dependentsCount || 0,
        email: employee.email,
        personalEmail: employee.personalEmail || "",
        phone: employee.phone || "",
        secondaryPhone: employee.secondaryPhone || "",
        workPhone: employee.workPhone || "",
        currentResidenceAddress: employee.currentResidenceAddress || "",
        shortNationalAddress: employee.shortNationalAddress || "",
        homeCountryAddress: employee.homeCountryAddress,
        region: employee.region || "",
        mainDepartment: employee.mainDepartment || "",
        careerTrack: employee.careerTrack || "",
        sector: employee.sector || "",
        currentRoleName: employee.currentRoleName || "",
        specialization: employee.specialization || "",
        joiningDate: employee.joiningDate || employee.hireDate || "",
        annualLeaveCalculation: employee.annualLeaveCalculation || "من تاريخ المباشرة",
        experienceYears: employee.experienceYears ?? 0,
        probationDays: employee.probationDays ?? 90,
        kingdomEntryDate: employee.kingdomEntryDate || "",
        highestQualification: employee.highestQualification || employee.educationDegree || "",
        shiftId: employee.shiftId || "",
        departmentId: employee.departmentId,
        departmentName: employee.departmentName,
        subsidiaryId: employee.subsidiaryId,
        subsidiaryName: employee.subsidiaryName,
        jobTitleAr: employee.jobTitleAr,
        jobTitleEn: employee.jobTitleEn || "",
        jobGrade: employee.jobGrade || "",
        costCenter: employee.costCenter || "",
        workType: employee.workType || "on_site",
        workLocationId: employee.workLocationId,
        workLocationName: employee.workLocationName,
        hireDate: employee.hireDate,
        contractStartDate: employee.contractStartDate || employee.hireDate,
        contractEndDate: employee.contractEndDate || "",
        qiwaContractNo: employee.qiwaContractNo || "",
        contractDurationType: employee.contractDurationType || "fixed_term",
        contractAnnualLeaveDays: employee.contractAnnualLeaveDays ?? 21,
        annualLeavePolicy: employee.annualLeavePolicy || "لائحة العمل القياسية (21 يوماً)",
        annualLeavePolicyId: employee.annualLeavePolicyId || "",
        annualLeavePolicyCode: employee.annualLeavePolicyCode || "",
        contractWorkPattern: employee.contractWorkPattern || "full_time",
        workJurisdiction: employee.workJurisdiction || "inside_kingdom",
        weeklyWorkDays: employee.weeklyWorkDays ?? 5,
        weeklyRestDays: employee.weeklyRestDays ?? 2,
        workHoursStandard: employee.workHoursStandard || "daily",
        standardWorkHoursCount: employee.standardWorkHoursCount ?? 8,
        qiwaContractClauses: employee.qiwaContractClauses || "",
        contractAttachmentName: employee.contractAttachmentName || "",
        contractAttachmentUrl: employee.contractAttachmentUrl || "",
        contractAttachmentStoragePath: employee.contractAttachmentStoragePath || "",
        contractNotes: employee.contractNotes || "",
        contractAutoRenew: employee.contractAutoRenew ?? true,
        contractHistory: employee.contractHistory || [],
        yearsOfService: dynamicYears,
        contractType: employee.contractType,
        status: employee.status,
        basicSalary: employee.basicSalary,
        housingAllowance: employee.housingAllowance ?? 0,
        transportAllowance: employee.transportAllowance ?? 0,
        otherAllowances: employee.otherAllowances ?? 0,
        totalSalary: employee.totalSalary,
        jobCategory: employee.jobCategory || "",
        sponsorName: employee.sponsorName || "",
        paymentMethod: employee.paymentMethod || "bank",
        bankName: employee.bankName || "",
        bankCommissionStatus: employee.bankCommissionStatus || "not_deducted",
        bankAccountNumber: employee.bankAccountNumber || "",
        iban: employee.iban || "",
        lockBankData: Boolean(employee.lockBankData),
        customAllowances: employee.customAllowances || [],
        customDeductions: employee.customDeductions || [],
        gosiNumber: employee.gosiNumber || "",
        managerId: employee.managerId,
        managerName: employee.managerName,
        educationDegree: employee.educationDegree || employee.highestQualification || "",
        university: employee.university || "",
        graduationYear: employee.graduationYear,
        educationRecords: employee.educationRecords || [],
        certifications: employee.certifications || [],
        certificationRecords: employee.certificationRecords || [],
        languages: employee.languages || [],
        documentsList: employee.documentsList || [],
        shiftNameAr: employee.shiftNameAr || "",
        nationalAddress: employee.nationalAddress,
        emergencyContact: employee.emergencyContact,
      });
      setIsEditing(false);
      setEditingAddressCard(null);
      setIsEditingContractCard(false);
    }
  }, [employee]);

  const profileHealth = useMemo(
    () => evaluateEmployeeProfileHealth({ ...(employee ?? {}), ...formData }),
    [employee, formData],
  );

  const resolvedWorkSchedule = useMemo(
    () =>
      resolveEmployeeWorkSchedule({
        employee: employee
          ? {
              ...employee,
              shiftId: formData.shiftId || employee.shiftId,
              workLocationId: formData.workLocationId || employee.workLocationId,
            }
          : null,
        shifts,
        workLocations,
        company,
      }),
    [employee, formData.shiftId, formData.workLocationId, shifts, workLocations, company],
  );

  const contractRenewalScan = useMemo(
    () =>
      scanEmployeeContractsForRenewal({
        employee: employee ?? {},
        leaveTypes,
      }),
    [employee, leaveTypes],
  );

  const contractEditLeaveOptions = useMemo(
    () =>
      buildContractLeavePolicyCatalog({
        leaveTypes,
        contractDurationType: formData.contractDurationType || employee?.contractDurationType,
        totalServiceYears: contractRenewalScan.totalServiceYears,
      }),
    [
      leaveTypes,
      formData.contractDurationType,
      employee?.contractDurationType,
      contractRenewalScan.totalServiceYears,
    ],
  );

  const modalLeaveOptions = useMemo(
    () =>
      buildContractLeavePolicyCatalog({
        leaveTypes,
        contractDurationType: newContractForm.contractDurationType,
        totalServiceYears: contractRenewalScan.totalServiceYears,
      }),
    [leaveTypes, newContractForm.contractDurationType, contractRenewalScan.totalServiceYears],
  );

  const supportingStatutoryLeaves = useMemo(
    () => getSupportingStatutoryLeaves(leaveTypes),
    [leaveTypes],
  );

  if (isEmployeeLoading && !employee) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-6 text-center space-y-4">
        <div className="h-10 w-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-muted-foreground font-semibold">
          جاري استرجاع السجل الموحد للموظف...
        </p>
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-6 text-center space-y-4">
        <div className="h-16 w-16 rounded-full bg-muted text-muted-foreground flex items-center justify-center">
          <UserX className="h-8 w-8" />
        </div>
        <div>
          <h2 className="text-xl font-black text-foreground">الموظف المطلوب غير موجود</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-md">
            لم يتم العثور على سجل للموظف بالمعرّف المحدد ضمن نطاق صلاحيات المنشأة الحالية.
          </p>
        </div>
        <Button
          onClick={onBack}
          variant="outline"
          className="rounded-full text-xs font-bold gap-2 cursor-pointer mt-2"
        >
          <ArrowRight className="h-4 w-4" />
          العودة لدليل الموظفين
        </Button>
      </div>
    );
  }

  const canEditHr = canEditHrProfile(currentRole);
  const canEditAssign = canEditAssignment(currentRole);
  const canEditPay = canEditPayroll(currentRole);
  const canEditBnk = canEditBank(currentRole);
  const canEditLifecycle = canChangeLifecycle(currentRole);
  const canEdit = canEditHr || canEditAssign || canEditPay || canEditBnk;
  const isOwnProfile = Boolean(
    authUser?.id &&
      (employee.userId === authUser.id ||
        (employee.email && authUser.email && employee.email.toLowerCase() === authUser.email.toLowerCase())),
  );
  const canEditSelfDetails = canEdit || isOwnProfile;
  const canManage = canEditLifecycle || canEdit;
  const canViewPayroll = canAccessModule(currentRole, "payroll");
  const canViewFinancials = canViewPayroll || isOwnProfile;

  const uploadEmployeeAttachment = async (
    file: File,
    entityType:
      | "employee_contract"
      | "employee_qualification"
      | "employee_certification"
      | "employee_document",
    prefix: string,
  ): Promise<{ fileName: string; storagePath: string; fileUrl: string }> => {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error("الحد الأقصى لحجم الملف المرفق هو 10 ميجابايت");
    }
    const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
    const objectPath = `employees/${employee.id}/${prefix}-${Date.now()}.${ext}`;
    if (isStorageInDemoMode()) {
      return {
        fileName: file.name,
        storagePath: objectPath,
        fileUrl: URL.createObjectURL(file),
      };
    }
    await uploadSecureFile({
      bucket: "employee-documents",
      objectPath,
      file,
      originalFilename: file.name,
      contentType: file.type || "application/octet-stream",
      entityType,
      entityId: employee.id,
      employeeId: employee.id,
      companyId: employee.companyId || company?.id,
    });
    let signedUrl = "";
    try {
      const signed = await createSignedDownloadUrl("employee-documents", objectPath, {
        expiresInSeconds: 3600,
      });
      signedUrl = signed.signedUrl;
    } catch {
      signedUrl = "";
    }
    return {
      fileName: file.name,
      storagePath: objectPath,
      fileUrl: signedUrl,
    };
  };

  const handleOpenAttachment = async (storagePath?: string, fileUrl?: string) => {
    try {
      if (storagePath && !isStorageInDemoMode()) {
        const signed = await createSignedDownloadUrl("employee-documents", storagePath, {
          expiresInSeconds: 3600,
        });
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
        return;
      }
      if (fileUrl) {
        window.open(fileUrl, "_blank", "noopener,noreferrer");
        return;
      }
      toast.info("لا يوجد ملف مرفق قابل للمعاينة لهذا السجل");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر فتح الملف المرفق");
    }
  };

  const handleSaveAddressCard = async (section: "national" | "home" | "emergency") => {
    if (!employee || isSavingQuickCard) return;
    setIsSavingQuickCard(true);
    try {
      let patch: Partial<Employee> = {};
      if (section === "national") {
        patch = {
          shortNationalAddress: (formData.shortNationalAddress || "").trim().toUpperCase(),
          currentResidenceAddress: (formData.currentResidenceAddress || "").trim(),
          nationalAddress: {
            buildingNo: formData.nationalAddress?.buildingNo || "",
            street: formData.nationalAddress?.street || "",
            district: formData.nationalAddress?.district || "",
            city: formData.nationalAddress?.city || "",
            postalCode: formData.nationalAddress?.postalCode || "",
            additionalNo: formData.nationalAddress?.additionalNo || "",
          },
        };
      } else if (section === "home") {
        patch = {
          homeCountryAddress: {
            country: formData.homeCountryAddress?.country || "",
            city: formData.homeCountryAddress?.city || "",
            detailedAddress: formData.homeCountryAddress?.detailedAddress || "",
            phone: formData.homeCountryAddress?.phone || "",
          },
        };
      } else {
        patch = {
          emergencyContact: {
            name: formData.emergencyContact?.name || "",
            relation: formData.emergencyContact?.relation || "",
            phone: formData.emergencyContact?.phone || "",
          },
        };
      }
      const ok = await updateEmployee(employee.id, patch);
      if (ok) {
        setEditingAddressCard(null);
        await refetchEmployee();
        toast.success(
          section === "national"
            ? "تم حفظ العنوان الوطني وعنوان الإقامة بنجاح"
            : section === "home"
              ? "تم حفظ عنوان الإقامة في البلد الأم بنجاح"
              : "تم حفظ بيانات جهة اتصال الطوارئ بنجاح",
        );
      }
    } finally {
      setIsSavingQuickCard(false);
    }
  };

  const handleQuickShiftChange = async (nextShiftId: string) => {
    const matched = shifts.find((s) => s.id === nextShiftId);
    setFormData((prev) => ({
      ...prev,
      shiftId: nextShiftId,
      shiftNameAr: matched?.nameAr || "",
    }));
    if (!isEditing && canEdit) {
      const ok = await updateEmployee(employee.id, {
        shiftId: nextShiftId,
        shiftNameAr: matched?.nameAr || "",
      });
      if (ok) {
        await refetchEmployee();
        toast.success(
          matched
            ? `تم إسناد جدول الدوام «${matched.nameAr}» للموظف بنجاح`
            : "تم إعادة الموظف إلى جدول الدوام الافتراضي للفرع",
        );
      }
    }
  };

  const handleSaveContractCard = async () => {
    if (!employee || !canEdit || isSavingQuickCard) return;
    setIsSavingQuickCard(true);
    try {
      let attachmentName = formData.contractAttachmentName || employee.contractAttachmentName || "";
      let attachmentStoragePath =
        formData.contractAttachmentStoragePath || employee.contractAttachmentStoragePath || "";
      let attachmentUrl = formData.contractAttachmentUrl || employee.contractAttachmentUrl || "";
      const nextDocs = [...(employee.documentsList || [])];

      if (contractEditFile) {
        const uploaded = await uploadEmployeeAttachment(
          contractEditFile,
          "employee_contract",
          "contract",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
        nextDocs.unshift({
          id: `doc-contract-${Date.now()}`,
          type: "contract",
          category: "contract",
          title: `عقد العمل — ${formData.qiwaContractNo || employee.qiwaContractNo || "عقد حالي"}`,
          docNo: formData.qiwaContractNo || employee.qiwaContractNo || employee.employeeNo,
          expiryDate: formData.contractEndDate || "غير محدد",
          status: "valid",
          storagePath: uploaded.storagePath,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }

      const workDays = Number(formData.weeklyWorkDays ?? 5);
      const restDays =
        formData.weeklyRestDays !== undefined
          ? Number(formData.weeklyRestDays)
          : Math.max(0, 7 - workDays);

      const ok = await updateEmployee(employee.id, {
        qiwaContractNo: (formData.qiwaContractNo || "").trim(),
        contractDurationType: formData.contractDurationType || "fixed_term",
        contractType: formData.contractType ?? employee.contractType ?? "full_time",
        contractStartDate: formData.contractStartDate || employee.hireDate,
        contractEndDate:
          formData.contractDurationType === "indefinite" ? "" : formData.contractEndDate || "",
        contractAnnualLeaveDays:
          formData.contractDurationType === "ajeer"
            ? 0
            : Number(formData.contractAnnualLeaveDays ?? 21),
        annualLeavePolicy:
          formData.contractDurationType === "ajeer"
            ? "نظام أجير (بدون إجازة سنوية)"
            : formData.annualLeavePolicy || "لائحة العمل القياسية",
        annualLeavePolicyId:
          formData.contractDurationType === "ajeer"
            ? "AJEER_ZERO"
            : formData.annualLeavePolicyId || "",
        annualLeavePolicyCode:
          formData.contractDurationType === "ajeer"
            ? "AJEER_ZERO"
            : formData.annualLeavePolicyCode || "",
        weeklyWorkDays: workDays,
        weeklyRestDays: restDays,
        standardWorkHoursCount: Number(formData.standardWorkHoursCount ?? 8),
        workHoursStandard: formData.workHoursStandard || "daily",
        qiwaContractClauses: formData.qiwaContractClauses || "",
        contractNotes: formData.contractNotes || "",
        contractAutoRenew: formData.contractAutoRenew ?? true,
        contractAttachmentName: attachmentName,
        contractAttachmentStoragePath: attachmentStoragePath,
        contractAttachmentUrl: attachmentUrl,
        ...(contractEditFile ? { documentsList: nextDocs } : {}),
      });
      if (ok) {
        setContractEditFile(null);
        setIsEditingContractCard(false);
        await refetchEmployee();
        toast.success("تم حفظ تعديلات العقد بنجاح");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ تعديلات العقد");
    } finally {
      setIsSavingQuickCard(false);
    }
  };

  const applySmartRenewalScanToForm = (
    mode: "auto_renewal" | "new_contract",
    scanResult = contractRenewalScan,
  ) => {
    setContractModalMode(mode);
    if (mode === "auto_renewal") {
      setNewContractForm({
        qiwaContractNo: "",
        contractDurationType: scanResult.suggestedDurationType,
        contractType: scanResult.suggestedContractType,
        startDate: scanResult.suggestedStartDate,
        endDate: scanResult.suggestedEndDate,
        annualLeaveDays: scanResult.recommendedLeavePolicy.daysPerYear,
        annualLeavePolicy: scanResult.recommendedLeavePolicy.shortLabelAr,
        annualLeavePolicyId: scanResult.recommendedLeavePolicy.id,
        annualLeavePolicyCode: scanResult.recommendedLeavePolicy.code,
        weeklyWorkDays: scanResult.inheritedTerms.weeklyWorkDays,
        weeklyRestDays: scanResult.inheritedTerms.weeklyRestDays,
        standardWorkHoursCount: scanResult.inheritedTerms.standardWorkHoursCount,
        workHoursStandard: scanResult.inheritedTerms.workHoursStandard,
        clauses: scanResult.inheritedTerms.clauses,
        notes: scanResult.leaveUpgradedTo30ByLaw
          ? `تجديد تلقائي رقم ${scanResult.nextRenewalNumber} — ترقية الإجازة إلى ${scanResult.recommendedLeavePolicy.daysPerYear} يوماً (المادة 109 — 5 سنوات خدمة متصلة)`
          : `تجديد تلقائي رقم ${scanResult.nextRenewalNumber} بناءً على فحص العقود السابقة ولائحة الإجازات`,
        autoRenew: scanResult.inheritedTerms.autoRenew,
      });
    } else {
      const today = new Date().toISOString().slice(0, 10);
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      const freshOptions = buildContractLeavePolicyCatalog({
        leaveTypes,
        contractDurationType: "fixed_term",
        totalServiceYears: scanResult.totalServiceYears,
      });
      const defaultPolicy = freshOptions[0];
      setNewContractForm({
        qiwaContractNo: "",
        contractDurationType: "fixed_term",
        contractType: (employee.contractType || "full_time") as ContractType,
        startDate: today,
        endDate: nextYear.toISOString().slice(0, 10),
        annualLeaveDays: defaultPolicy?.daysPerYear ?? 21,
        annualLeavePolicy: defaultPolicy?.shortLabelAr ?? "لائحة العمل القياسية (21 يوماً)",
        annualLeavePolicyId: defaultPolicy?.id ?? "",
        annualLeavePolicyCode: defaultPolicy?.code ?? "SA_ANNUAL",
        weeklyWorkDays: employee.weeklyWorkDays ?? 5,
        weeklyRestDays: employee.weeklyRestDays ?? 2,
        standardWorkHoursCount: employee.standardWorkHoursCount ?? 8,
        workHoursStandard: employee.workHoursStandard || "daily",
        clauses: "",
        notes: "",
        autoRenew: true,
      });
    }
  };

  const handleOpenNewContractModal = (preferredMode?: "auto_renewal" | "new_contract") => {
    const freshScan = scanEmployeeContractsForRenewal({ employee, leaveTypes });
    const initialMode =
      preferredMode ?? (freshScan.hasExistingContract ? "auto_renewal" : "new_contract");
    applySmartRenewalScanToForm(initialMode, freshScan);
    setNewContractFile(null);
    setIsNewContractModalOpen(true);
  };

  const handleCreateNewContract = async () => {
    if (!employee || !canEdit || isSubmittingNewContract) return;
    if (!newContractForm.startDate) {
      toast.error("يرجى تحديد تاريخ بداية العقد الجديد");
      return;
    }
    if (newContractForm.contractDurationType !== "indefinite" && !newContractForm.endDate) {
      toast.error("يرجى تحديد تاريخ نهاية العقد أو اختيار عقد غير محدد المدة");
      return;
    }
    setIsSubmittingNewContract(true);
    try {
      let attachmentName = "";
      let attachmentStoragePath = "";
      let attachmentUrl = "";
      const nextDocs = [...(employee.documentsList || [])];

      if (newContractFile) {
        const uploaded = await uploadEmployeeAttachment(
          newContractFile,
          "employee_contract",
          "contract-new",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
        nextDocs.unshift({
          id: `doc-contract-${Date.now()}`,
          type: "contract",
          category: "contract",
          title: `عقد عمل جديد — ${newContractForm.qiwaContractNo || newContractForm.startDate}`,
          docNo: newContractForm.qiwaContractNo || employee.employeeNo,
          expiryDate:
            newContractForm.contractDurationType === "indefinite"
              ? "غير محدد"
              : newContractForm.endDate,
          status: "valid",
          storagePath: uploaded.storagePath,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }

      const prevHistory: EmployeeContractRecord[] = [...(employee.contractHistory || [])];
      if (employee.contractStartDate || employee.qiwaContractNo || employee.contractEndDate) {
        prevHistory.unshift({
          id: `ctr-${Date.now()}-prev`,
          qiwaContractNo: employee.qiwaContractNo || undefined,
          contractDurationType: employee.contractDurationType || "fixed_term",
          contractType: employee.contractType ?? "full_time",
          startDate: employee.contractStartDate || employee.hireDate || "",
          endDate: employee.contractEndDate || undefined,
          annualLeaveDays: employee.contractAnnualLeaveDays ?? 21,
          annualLeavePolicy: employee.annualLeavePolicy,
          annualLeavePolicyId: employee.annualLeavePolicyId,
          annualLeavePolicyCode: employee.annualLeavePolicyCode,
          autoRenew: employee.contractAutoRenew ?? true,
          renewalMode: contractModalMode,
          weeklyWorkDays: employee.weeklyWorkDays ?? 5,
          weeklyRestDays: employee.weeklyRestDays ?? 2,
          standardWorkHoursCount: employee.standardWorkHoursCount ?? 8,
          workHoursStandard: employee.workHoursStandard || "daily",
          clauses: employee.qiwaContractClauses,
          notes: employee.contractNotes,
          attachmentName: employee.contractAttachmentName,
          attachmentUrl: employee.contractAttachmentUrl,
          attachmentStoragePath: employee.contractAttachmentStoragePath,
          status: "renewed",
          createdAt: new Date().toISOString(),
        });
      }

      const ok = await updateEmployee(employee.id, {
        qiwaContractNo: newContractForm.qiwaContractNo.trim(),
        contractDurationType: newContractForm.contractDurationType,
        contractType: newContractForm.contractType,
        contractStartDate: newContractForm.startDate,
        contractEndDate:
          newContractForm.contractDurationType === "indefinite" ? "" : newContractForm.endDate,
        contractAnnualLeaveDays:
          newContractForm.contractDurationType === "ajeer"
            ? 0
            : Number(newContractForm.annualLeaveDays),
        annualLeavePolicy:
          newContractForm.contractDurationType === "ajeer"
            ? "نظام أجير (بدون إجازة سنوية)"
            : newContractForm.annualLeavePolicy,
        annualLeavePolicyId:
          newContractForm.contractDurationType === "ajeer"
            ? "AJEER_ZERO"
            : newContractForm.annualLeavePolicyId,
        annualLeavePolicyCode:
          newContractForm.contractDurationType === "ajeer"
            ? "AJEER_ZERO"
            : newContractForm.annualLeavePolicyCode,
        weeklyWorkDays: Number(newContractForm.weeklyWorkDays),
        weeklyRestDays: Number(newContractForm.weeklyRestDays),
        standardWorkHoursCount: Number(newContractForm.standardWorkHoursCount),
        workHoursStandard: newContractForm.workHoursStandard,
        qiwaContractClauses: newContractForm.clauses.trim(),
        contractNotes: newContractForm.notes.trim(),
        contractAutoRenew: newContractForm.autoRenew,
        contractAttachmentName: attachmentName || undefined,
        contractAttachmentStoragePath: attachmentStoragePath || undefined,
        contractAttachmentUrl: attachmentUrl || undefined,
        contractHistory: prevHistory,
        ...(newContractFile ? { documentsList: nextDocs } : {}),
      });

      if (ok) {
        setIsNewContractModalOpen(false);
        setNewContractFile(null);
        await refetchEmployee();
        toast.success("تم اعتماد وإضافة العقد الجديد وأرشفة العقد السابق بنجاح");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إضافة العقد الجديد");
    } finally {
      setIsSubmittingNewContract(false);
    }
  };

  const handleAddEducationRecord = async () => {
    if (!employee || !canEditSelfDetails || isSubmittingEdu) return;
    if (!eduForm.degree.trim() || !eduForm.institution.trim()) {
      toast.error("يرجى إدخال الدرجة العلمية واسم الجامعة أو الجهة التعليمية");
      return;
    }
    setIsSubmittingEdu(true);
    try {
      let attachmentName: string | undefined;
      let attachmentStoragePath: string | undefined;
      let attachmentUrl: string | undefined;
      const nextDocs = [...(employee.documentsList || [])];

      if (eduFile) {
        const uploaded = await uploadEmployeeAttachment(
          eduFile,
          "employee_qualification",
          "qualification",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
        nextDocs.unshift({
          id: `doc-edu-${Date.now()}`,
          type: "qualification",
          category: "qualification",
          title: `شهادة ${eduForm.degree}${eduForm.major ? ` — ${eduForm.major}` : ""}`,
          docNo: eduForm.graduationYear || "مؤهل",
          expiryDate: "دائم",
          status: "valid",
          storagePath: uploaded.storagePath,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }

      const newRec: EmployeeEducationRecord = {
        id: `edu-${Date.now()}`,
        degree: eduForm.degree.trim(),
        major: eduForm.major.trim() || undefined,
        institution: eduForm.institution.trim(),
        graduationYear: eduForm.graduationYear ? Number(eduForm.graduationYear) : undefined,
        gradeOrGpa: eduForm.gradeOrGpa.trim() || undefined,
        country: eduForm.country.trim() || undefined,
        attachmentName,
        attachmentStoragePath,
        attachmentUrl,
        addedAt: new Date().toISOString().slice(0, 10),
      };

      const nextList = [newRec, ...(employee.educationRecords || [])];
      const degreeSummary = newRec.major ? `${newRec.degree} — ${newRec.major}` : newRec.degree;

      const ok = await updateEmployee(employee.id, {
        educationRecords: nextList,
        educationDegree: degreeSummary,
        highestQualification: newRec.degree,
        university: newRec.institution,
        graduationYear: newRec.graduationYear,
        ...(eduFile ? { documentsList: nextDocs } : {}),
      });
      if (ok) {
        setIsAddEducationModalOpen(false);
        setEduFile(null);
        setEduForm({
          degree: "بكالوريوس",
          major: "",
          institution: "",
          graduationYear: String(new Date().getFullYear()),
          gradeOrGpa: "",
          country: "المملكة العربية السعودية",
        });
        await refetchEmployee();
        toast.success("تمت إضافة المؤهل الدراسي بنجاح");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إضافة المؤهل الدراسي");
    } finally {
      setIsSubmittingEdu(false);
    }
  };

  const handleDeleteEducationRecord = async (recordId: string) => {
    if (!employee || !canEditSelfDetails) return;
    const nextList = (employee.educationRecords || []).filter((r) => r.id !== recordId);
    const primary = nextList[0];
    const ok = await updateEmployee(employee.id, {
      educationRecords: nextList,
      educationDegree: primary
        ? primary.major
          ? `${primary.degree} — ${primary.major}`
          : primary.degree
        : "",
      university: primary?.institution || "",
      graduationYear: primary?.graduationYear,
    });
    if (ok) {
      await refetchEmployee();
      toast.success("تم حذف المؤهل الدراسي من السجل");
    }
  };

  const handleAddCertificationRecord = async () => {
    if (!employee || !canEditSelfDetails || isSubmittingCert) return;
    if (!certForm.title.trim()) {
      toast.error("يرجى إدخال اسم الشهادة المهنية أو الدورة التدريبية");
      return;
    }
    setIsSubmittingCert(true);
    try {
      let attachmentName: string | undefined;
      let attachmentStoragePath: string | undefined;
      let attachmentUrl: string | undefined;
      const nextDocs = [...(employee.documentsList || [])];

      if (certFile) {
        const uploaded = await uploadEmployeeAttachment(
          certFile,
          "employee_certification",
          "certification",
        );
        attachmentName = uploaded.fileName;
        attachmentStoragePath = uploaded.storagePath;
        attachmentUrl = uploaded.fileUrl;
        nextDocs.unshift({
          id: `doc-cert-${Date.now()}`,
          type: "certification",
          category: "certification",
          title: certForm.title.trim(),
          docNo: certForm.credentialId.trim() || "شهادة مهنية",
          expiryDate: certForm.expiryDate || "دائم",
          status: "valid",
          storagePath: uploaded.storagePath,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        });
      }

      const newCert: EmployeeCertificationRecord = {
        id: `cert-${Date.now()}`,
        title: certForm.title.trim(),
        issuer: certForm.issuer.trim() || undefined,
        credentialId: certForm.credentialId.trim() || undefined,
        issueDate: certForm.issueDate || undefined,
        expiryDate: certForm.expiryDate || undefined,
        attachmentName,
        attachmentStoragePath,
        attachmentUrl,
        addedAt: new Date().toISOString().slice(0, 10),
      };

      const nextCertRecords = [newCert, ...(employee.certificationRecords || [])];
      const nextLegacyCerts = Array.from(
        new Set([...(employee.certifications || []), newCert.title]),
      );

      const ok = await updateEmployee(employee.id, {
        certificationRecords: nextCertRecords,
        certifications: nextLegacyCerts,
        ...(certFile ? { documentsList: nextDocs } : {}),
      });
      if (ok) {
        setIsAddCertModalOpen(false);
        setCertFile(null);
        setCertForm({
          title: "",
          issuer: "",
          credentialId: "",
          issueDate: new Date().toISOString().slice(0, 10),
          expiryDate: "",
        });
        await refetchEmployee();
        toast.success("تمت إضافة الشهادة المهنية بنجاح");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إضافة الشهادة المهنية");
    } finally {
      setIsSubmittingCert(false);
    }
  };

  const handleDeleteCertificationRecord = async (recordId: string, titleToRemove?: string) => {
    if (!employee || !canEditSelfDetails) return;
    const nextCertRecords = (employee.certificationRecords || []).filter((c) => c.id !== recordId);
    const nextLegacyCerts = titleToRemove
      ? (employee.certifications || []).filter((c) => c !== titleToRemove)
      : employee.certifications || [];
    const ok = await updateEmployee(employee.id, {
      certificationRecords: nextCertRecords,
      certifications: nextLegacyCerts,
    });
    if (ok) {
      await refetchEmployee();
      toast.success("تم حذف الشهادة من السجل");
    }
  };

  const handleAddLanguage = async () => {
    const lang = newLanguageInput.trim();
    if (!lang || !employee || !canEditSelfDetails) return;
    const nextLangs = Array.from(new Set([...(employee.languages || []), lang]));
    const ok = await updateEmployee(employee.id, { languages: nextLangs });
    if (ok) {
      setNewLanguageInput("");
      await refetchEmployee();
      toast.success(`تمت إضافة اللغة (${lang}) بنجاح`);
    }
  };

  const handleRemoveLanguage = async (lang: string) => {
    if (!employee || !canEditSelfDetails) return;
    const nextLangs = (employee.languages || []).filter((l) => l !== lang);
    const ok = await updateEmployee(employee.id, { languages: nextLangs });
    if (ok) {
      await refetchEmployee();
      toast.success(`تم حذف اللغة (${lang})`);
    }
  };

  const handleAddVaultDocument = async () => {
    if (!employee || !canEditSelfDetails || isSubmittingVaultDoc) return;
    if (!vaultDocForm.title.trim()) {
      toast.error("يرجى إدخال عنوان المستند");
      return;
    }
    setIsSubmittingVaultDoc(true);
    try {
      let storagePath: string | undefined;
      let fileUrl: string | undefined;
      let fileName: string | undefined;

      if (vaultDocFile) {
        const uploaded = await uploadEmployeeAttachment(
          vaultDocFile,
          "employee_document",
          vaultDocForm.category || "doc",
        );
        storagePath = uploaded.storagePath;
        fileUrl = uploaded.fileUrl;
        fileName = uploaded.fileName;
      }

      const alertWindowDays = Math.max(
        1,
        Number(basicDataSetupState.general?.docExpiryAlertDays ?? 30),
      );
      const expiry = vaultDocForm.expiryDate || "غير محدد";
      const status: "valid" | "expiring" | "expired" =
        vaultDocForm.expiryDate && Date.parse(vaultDocForm.expiryDate) < Date.now()
          ? "expired"
          : vaultDocForm.expiryDate &&
              Date.parse(vaultDocForm.expiryDate) - Date.now() <
                alertWindowDays * 24 * 60 * 60 * 1000
            ? "expiring"
            : "valid";

      const nextDocs = [
        {
          id: `doc-${Date.now()}`,
          type: vaultDocForm.category || "other",
          category: vaultDocForm.category || "other",
          title: vaultDocForm.title.trim(),
          docNo: vaultDocForm.docNo.trim() || "—",
          expiryDate: expiry,
          status,
          storagePath,
          fileUrl,
          fileName,
          uploadedAt: new Date().toISOString().slice(0, 10),
        },
        ...(employee.documentsList || []),
      ];

      const ok = await updateEmployee(employee.id, { documentsList: nextDocs });
      if (ok) {
        setIsAddVaultDocModalOpen(false);
        setVaultDocFile(null);
        setVaultDocForm({
          title: "",
          category: "qualification",
          docNo: "",
          expiryDate: "",
        });
        await refetchEmployee();
        toast.success("تم رفع وحفظ المستند في الخزينة الرقمية بنجاح");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر رفع المستند");
    } finally {
      setIsSubmittingVaultDoc(false);
    }
  };

  const handleDeleteVaultDocument = async (idx: number) => {
    if (!employee || !canEditSelfDetails) return;
    const nextDocs = (employee.documentsList || []).filter((_, i) => i !== idx);
    const ok = await updateEmployee(employee.id, { documentsList: nextDocs });
    if (ok) {
      await refetchEmployee();
      toast.success("تم حذف المستند من الخزينة الرقمية");
    }
  };

  const handleQuickSavePatch = async (
    patch: Partial<Employee>,
    successMsg: string,
  ): Promise<boolean> => {
    if (!employee) return false;
    const ok = await updateEmployee(employee.id, patch);
    if (ok) {
      await refetchEmployee();
      toast.success(successMsg);
    }
    return ok;
  };

  const handleAddAssignedAsset = async () => {
    if (!employee || !canEdit || isSubmittingAsset) return;
    if (!assetForm.name.trim()) {
      toast.error("يرجى إدخال اسم العهدة أو الجهاز");
      return;
    }
    setIsSubmittingAsset(true);
    try {
      const nextAssets = [
        {
          id: `ast-${Date.now()}`,
          type: assetForm.type,
          name: assetForm.name.trim(),
          serialNo: assetForm.serialNo.trim() || "—",
          assignedDate: assetForm.assignedDate || new Date().toISOString().slice(0, 10),
          status: "assigned" as const,
          condition: assetForm.condition.trim() || "ممتاز",
          notes: assetForm.notes.trim() || undefined,
        },
        ...(employee.assignedAssets || []),
      ];
      const ok = await handleQuickSavePatch(
        { assignedAssets: nextAssets },
        `تم تسليم العهدة «${assetForm.name.trim()}» وتسجيلها في ذمة الموظف`,
      );
      if (ok) {
        setIsAddAssetModalOpen(false);
        setAssetForm({
          type: DEFAULT_ASSET_CATEGORIES_AR[0],
          name: "",
          serialNo: "",
          assignedDate: new Date().toISOString().slice(0, 10),
          condition: "جديد / ممتاز",
          notes: "",
        });
      }
    } finally {
      setIsSubmittingAsset(false);
    }
  };

  const handleToggleAssetReturn = async (idx: number) => {
    if (!employee || !canEdit) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    const nextAssets = (employee.assignedAssets || []).map((ast, i) =>
      i === idx
        ? {
            ...ast,
            status: (ast.status === "returned" ? "assigned" : "returned") as "assigned" | "returned",
            returnedDate: ast.status === "returned" ? undefined : todayIso,
          }
        : ast,
    );
    await handleQuickSavePatch(
      { assignedAssets: nextAssets },
      "تم تحديث حالة تسليم وإخلاء العهدة بنجاح",
    );
  };

  const handleDeleteAssignedAsset = async (idx: number) => {
    if (!employee || !canEdit) return;
    const nextAssets = (employee.assignedAssets || []).filter((_, i) => i !== idx);
    await handleQuickSavePatch({ assignedAssets: nextAssets }, "تم حذف سجل العهدة");
  };

  const handleOpenStatusDialog = () => {
    const initialStatus: "active" | "on_leave" | "suspended" | "terminated" =
      employee.status === "on_leave" ||
      employee.status === "suspended" ||
      employee.status === "terminated"
        ? employee.status
        : "active";
    setTargetStatus(initialStatus);
    setStatusEffectiveDate(new Date().toISOString().slice(0, 10));
    setStatusReason("");
    setStatusTerminationType("resignation");
    setIsStatusDialogOpen(true);
  };

  const handleConfirmStatusChange = async () => {
    if (!canManage || isChangingStatus) return;
    if (targetStatus === employee.status) {
      toast.info("الموظف بالفعل على نفس الحالة الوظيفية المحددة");
      return;
    }
    if (!statusReason.trim()) {
      toast.error("يرجى كتابة سبب تغيير الحالة الوظيفية لتوثيقه في السجل");
      return;
    }
    setIsChangingStatus(true);
    try {
      const ok = await changeStatus(
        employee.id,
        targetStatus,
        statusEffectiveDate || undefined,
        statusReason.trim(),
        targetStatus === "terminated" ? statusTerminationType : undefined,
      );
      if (ok) {
        setFormData((prev) => ({ ...prev, status: targetStatus }));
        setIsStatusDialogOpen(false);
        void refetchEmployee();
      }
    } finally {
      setIsChangingStatus(false);
    }
  };
  const maskIban = (iban?: string) => {
    if (!iban) return "غير مسجل";
    const clean = iban.replace(/\s+/g, "");
    if (clean.length < 8) return "••••••••";
    return `${clean.slice(0, 4)} •••• •••• ${clean.slice(-4)}`;
  };

  const empLeaveBalancesList =
    liveEmpLeaveBalances.length > 0
      ? liveEmpLeaveBalances
      : employee
        ? leaveBalances.filter((b) => b.employeeId === employee.id)
        : [];
  const empLeaveBalance =
    findPrimaryAnnualLeaveBalance(empLeaveBalancesList, new Date().getFullYear()) || null;

  const empRequests = employee ? requests.filter((r) => r.requesterId === employee.id) : [];

  const handleJumpToTab = (
    tab: EmployeeProfileTabKey | EmployeeProfileTargetTabKey,
    startEdit = false,
  ) => {
    setActiveTab(tab);
    if (startEdit && canEdit) {
      setIsEditing(true);
    }
  };

  const handleCopyField = async (fieldKey: string, label: string, value?: string | null) => {
    if (!value) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedField(fieldKey);
      toast.success(`تم نسخ ${label}: ${value}`);
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 1800);
    } catch {
      toast.error(`تعذر نسخ ${label}`);
    }
  };

  // File Upload for Avatar
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !employee) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("حجم الصورة يجب أن لا يتجاوز 5 ميغابايت");
      return;
    }
    const validMimes = ["image/png", "image/jpeg", "image/webp"];
    if (!validMimes.includes(file.type)) {
      toast.error("صيغة الملف غير مدعومة. يرجى اختيار صورة بصيغة PNG أو JPG أو WebP");
      return;
    }

    try {
      let finalAvatarUrl: string;
      let newStoragePath: string | null = null;

      if (isStorageInDemoMode()) {
        finalAvatarUrl = URL.createObjectURL(file);
        const saved = await updateEmployee(employee.id, {
          avatarUrl: finalAvatarUrl,
          avatarStoragePath: newStoragePath,
        });
        if (saved) {
          setFormData((prev) => ({
            ...prev,
            avatarUrl: finalAvatarUrl,
            avatarStoragePath: newStoragePath,
          }));
          setIsAvatarModalOpen(false);
          toast.success("تم تحديث صورة البروفايل بنجاح!");
        }
      } else {
        const fileExt = file.name.split(".").pop() || "png";
        const objectPath = `${employee.companyId || "org"}/${employee.id}/avatar-${Date.now()}.${fileExt}`;

        // 1. Upload new file and register metadata in file_objects
        const uploadedFile = await uploadSecureFile({
          bucket: "employee-avatars",
          objectPath,
          file,
          originalFilename: file.name,
          contentType: file.type,
          entityType: "employee_avatar",
          entityId: employee.id,
          employeeId: employee.id,
          companyId: employee.companyId,
        });
        newStoragePath = objectPath;

        // 2. Persist avatar_storage_path to employee record (do not persist temporary signed URL)
        const oldStoragePath = employee.avatarStoragePath;
        let saved = false;
        try {
          saved = await updateEmployee(employee.id, {
            avatarStoragePath: newStoragePath,
          });
        } catch (updateErr) {
          await rollbackUploadedFile({
            fileId: uploadedFile?.id,
            bucket: "employee-avatars",
            objectPath: newStoragePath,
            reason: "avatar_update_failed",
          });
          throw updateErr;
        }

        if (!saved) {
          await rollbackUploadedFile({
            fileId: uploadedFile?.id,
            bucket: "employee-avatars",
            objectPath: newStoragePath,
            reason: "avatar_update_failed",
          });
          throw new Error("فشل حفظ مسار الصورة الرمزية في قاعدة البيانات");
        }

        // 3. Confirm commit before deleting old file
        if (employee.avatarStoragePath && employee.avatarStoragePath !== newStoragePath) {
          try {
            await deleteStorageFile("employee-avatars", employee.avatarStoragePath);
          } catch (delErr) {
            console.warn("Failed to delete previous avatar file:", delErr);
            await rollbackUploadedFile({
              bucket: "employee-avatars",
              objectPath: employee.avatarStoragePath,
              reason: "old_avatar_replaced",
            });
          }
        }

        // Generate short-lived signed URL for immediate local preview
        try {
          const signed = await createSignedDownloadUrl("employee-avatars", newStoragePath, {
            expiresInSeconds: 3600,
          });
          finalAvatarUrl = signed.signedUrl;
        } catch {
          finalAvatarUrl = "";
        }

        setFormData((prev) => ({
          ...prev,
          avatarUrl: finalAvatarUrl || prev.avatarUrl,
          avatarStoragePath: newStoragePath,
        }));
        setIsAvatarModalOpen(false);
        toast.success("تم تحديث صورة البروفايل بنجاح!");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "فشل رفع الصورة";
      toast.error(msg);
    }
  };

  const handleSelectPresetAvatar = async (url: string) => {
    if (isSaving || !employee) return;
    const saved = await updateEmployee(employee.id, {
      avatarUrl: url,
      avatarStoragePath: null,
    });
    if (!saved) return;
    setFormData((prev) => ({ ...prev, avatarUrl: url, avatarStoragePath: null }));
    setIsAvatarModalOpen(false);
    toast.success("تم تعيين شخصية الموشن جرافيك للموظف بنجاح!");
  };

  const handleSaveCustomAvatarUrl = async () => {
    if (!customAvatarUrl.trim() || isSaving || !employee) return;
    const saved = await updateEmployee(employee.id, {
      avatarUrl: customAvatarUrl,
      avatarStoragePath: null,
    });
    if (!saved) return;
    setFormData((prev) => ({ ...prev, avatarUrl: customAvatarUrl, avatarStoragePath: null }));
    setIsAvatarModalOpen(false);
    setCustomAvatarUrl("");
    toast.success("تم تحديث رابط الصورة بنجاح!");
  };

  const handleSaveChanges = async () => {
    if (isSaving || !employee) return;
    if (!formData.firstNameAr || !formData.lastNameAr || !formData.email) {
      toast.error("يرجى التأكد من استكمال الحقول الأساسية");
      return;
    }

    const basic = formData.basicSalary != null ? Number(formData.basicSalary) : (employee.basicSalary ?? 0);
    const housing =
      formData.housingAllowance != null
        ? Number(formData.housingAllowance)
        : (employee.housingAllowance ?? Math.round(basic * 0.25));
    const transport =
      formData.transportAllowance != null
        ? Number(formData.transportAllowance)
        : (employee.transportAllowance ?? Math.round(basic * 0.08));
    const customAllowancesSum = (formData.customAllowances ?? employee.customAllowances ?? []).reduce(
      (sum, item) => sum + (Number(item?.amount) || 0),
      0,
    );
    const rawOther =
      formData.otherAllowances != null ? Number(formData.otherAllowances) : (employee.otherAllowances ?? 0);
    const other = Math.max(rawOther, customAllowancesSum);
    const total = basic + housing + transport + other;

    const selectedDept = orgUnits.find((u) => u.id === formData.departmentId);
    const selectedSub = subsidiaries.find((s) => s.id === formData.subsidiaryId);
    const selectedLoc = workLocations.find((l) => l.id === formData.workLocationId);
    const selectedMgr = employees.find((e) => e.id === formData.managerId);

    const financialCalc = computeEmployeeFinancialRegulationSummary({
      employee: {
        ...employee,
        ...formData,
        basicSalary: basic,
        housingAllowance: housing,
        transportAllowance: transport,
        otherAllowances: other,
        totalSalary: total,
      },
      setupState: basicDataSetupState,
    });
    const gosiEmp = financialCalc.gosi.employeeAmount;
    const gosiComp = financialCalc.gosi.employerAmount;

    const liveCompletionScore = evaluateEmployeeProfileHealth({
      ...employee,
      ...formData,
      basicSalary: basic,
      housingAllowance: housing,
      transportAllowance: transport,
      otherAllowances: other,
      totalSalary: total,
    }).score;

    const { avatarUrl: formAvatarUrl, avatarStoragePath: formAvatarPath, ...restFormData } = formData;
    const updates: Partial<Employee> = {
      ...restFormData,
      ...(formAvatarUrl !== employee.avatarUrl ? { avatarUrl: formAvatarUrl } : {}),
      ...(formAvatarPath !== employee.avatarStoragePath
        ? { avatarStoragePath: formAvatarPath }
        : {}),
      basicSalary: basic,
      housingAllowance: housing,
      transportAllowance: transport,
      otherAllowances: other,
      totalSalary: total,
      completionScore: liveCompletionScore,
      gosiEmployeeDeduction: gosiEmp,
      gosiEmployerContribution: gosiComp,
      departmentName: selectedDept?.nameAr || formData.departmentName || employee.departmentName,
      subsidiaryName: selectedSub?.nameAr || formData.subsidiaryName || employee.subsidiaryName,
      workLocationName:
        selectedLoc?.nameAr || formData.workLocationName || employee.workLocationName,
      managerName: selectedMgr
        ? `${selectedMgr.firstNameAr} ${selectedMgr.lastNameAr}`
        : formData.managerName || employee.managerName,
    };

    const saved = await updateEmployee(employee.id, updates);
    if (!saved) return;
    toast.success(`تم حفظ وتحديث ملف الموظف (${updates.firstNameAr} ${updates.lastNameAr}) بنجاح!`);
    setIsEditing(false);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Breadcrumb & Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex items-center gap-3">
          <Button
            onClick={onBack}
            variant="outline"
            size="sm"
            className="rounded-full text-xs font-bold gap-2 border-border/80 hover:bg-secondary h-9 px-4 shadow-xs"
          >
            <ArrowRight className="h-4 w-4 text-primary" />
            {canAccessModule(currentRole, "employees")
              ? "العودة إلى دليل الموظفين"
              : currentRole === "line_manager"
                ? "العودة إلى دليل فريقي المباشر"
                : "العودة إلى الخدمة الذاتية"}
          </Button>

          <div className="h-4 w-px bg-border hidden sm:block" />

          <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
            <span>
              {canAccessModule(currentRole, "employees")
                ? "دليل الموظفين"
                : currentRole === "line_manager"
                  ? "فريقي المباشر"
                  : "الخدمة الذاتية"}
            </span>
            <span>/</span>
            <span>الملف الشخصي</span>
            <span>/</span>
            <span className="font-bold text-foreground">
              {employee.firstNameAr} {employee.lastNameAr}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              {isEditing ? (
                <>
                  <Button
                    size="sm"
                    onClick={handleSaveChanges}
                    className="rounded-full text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-5 h-9 shadow-xs"
                  >
                    <Save className="h-4 w-4" />
                    حفظ التعديلات
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsEditing(false)}
                    className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary px-4 h-9"
                  >
                    <X className="h-4 w-4" />
                    إلغاء
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground px-5 h-9 shadow-xs"
                >
                  <Edit className="h-4 w-4" />
                  تعديل بيانات الموظف
                </Button>
              )}
            </>
          )}

          {canManage && canEditLifecycle && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleOpenStatusDialog}
              data-testid="employee-change-status-btn"
              className="rounded-full text-xs font-bold gap-1.5 border-amber-400/60 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 px-4 h-9 shadow-xs cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              تغيير الحالة الوظيفية
            </Button>
          )}

          {(canEditLifecycle || canViewPayroll) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate({ to: "/payroll" })}
              data-testid="employee-start-termination-btn"
              className="rounded-full text-xs font-bold gap-1.5 border-rose-400/60 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 px-4 h-9 shadow-xs cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              بدء إجراءات إنهاء الخدمة والتصفية
            </Button>
          )}

          {canViewFinancials && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setDocModalType("salary_certificate")}
                className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary px-4 h-9 shadow-xs"
              >
                <Printer className="h-4 w-4 text-primary" />
                شهادة راتب (A4)
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setDocModalType("employment_contract")}
                className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary px-4 h-9 shadow-xs"
              >
                <FileText className="h-4 w-4 text-emerald-600" />
                عقد قوى
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Admin 1-Click SQL Repair Banner when live DB throws `permission denied for function has_role` */}
      {hasRoleRepairError && canAccessSetup(currentRole) && (
        <div
          dir="rtl"
          role="alert"
          data-testid="has-role-db-repair-banner"
          className="rounded-3xl border border-rose-300/80 bg-rose-50/95 dark:border-rose-800/70 dark:bg-rose-950/35 p-4 sm:p-5 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-rose-900 dark:text-rose-200">
                  إصلاح مطلوب مرة واحدة في قاعدة البيانات الحية (<code className="font-mono">has_role</code>)
                </h3>
                <p className="text-xs text-rose-800/90 dark:text-rose-300 leading-relaxed">
                  سبب رسالة <code className="font-mono font-bold px-1 py-0.5 rounded bg-rose-200/60 dark:bg-rose-900/60">permission denied for function has_role</code> هو أن مُحفّز التحديث <code className="font-mono">guard_employee_self_update</code> في قاعدة Supabase الحية ما زال بالنسخة القديمة. انسخ الكود التالي وشغّله مرة واحدة داخل <strong>Supabase SQL Editor</strong> وسيعمل الحفظ وتعديل البروفايل والصورة فوراً.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setHasRoleRepairError(null)}
              className="rounded-full p-1 text-rose-600 hover:bg-rose-200/50 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              data-testid="copy-has-role-sql-btn"
              onClick={handleCopyHasRoleRepairSql}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
            >
              {copiedRepairSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedRepairSql ? "تم نسخ كود الإصلاح ✓" : "نسخ كود الإصلاح SQL"}
            </Button>
            {supabaseSqlEditorUrl && (
              <a
                href={supabaseSqlEditorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-card px-3.5 h-9 text-xs font-bold text-rose-800 hover:bg-rose-100/60 dark:border-rose-800 dark:text-rose-200 transition-colors"
              >
                <Globe className="h-3.5 w-3.5" />
                فتح Supabase SQL Editor
              </a>
            )}
          </div>

          <details className="rounded-2xl border border-rose-200/80 dark:border-rose-800/50 bg-card/80 px-3 py-2 text-xs">
            <summary className="cursor-pointer font-bold text-rose-900 dark:text-rose-200">
              عرض كود الإصلاح الكامل (<code className="font-mono">0024_fix_has_role_permissions_and_employees_rls.sql</code>)
            </summary>
            <pre
              dir="ltr"
              className="mt-2 max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] font-mono text-slate-100 leading-relaxed"
            >
              {HAS_ROLE_DB_REPAIR_SQL}
            </pre>
          </details>
        </div>
      )}

      {/* Hero Profile Card with Executive Cover Banner & Avatar Changer */}
      <div
        data-testid="employee-profile-hero-card"
        className="rounded-3xl border border-border/80 bg-card shadow-xs overflow-hidden"
      >
        {/* Executive Gradient Cover Banner */}
        <div className="bg-gradient-to-l from-primary/15 via-primary/5 to-emerald-500/10 px-6 pt-4 pb-10 border-b border-border/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card/85 border border-border/60 px-3 py-1 text-foreground">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                {formData.subsidiaryName || employee.subsidiaryName || "المنشأة الرئيسية"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card/85 border border-border/60 px-3 py-1">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                {formData.workLocationName || employee.workLocationName || "المقر الرئيسي"}
              </span>
              {(formData.managerName || employee.managerName) && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-card/85 border border-border/60 px-3 py-1">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                  المدير المباشر:{" "}
                  <strong className="text-foreground">
                    {formData.managerName || employee.managerName}
                  </strong>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleJumpToTab("overview", false)}
              data-testid="hero-compliance-summary-pill"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                profileHealth.criticalAlertsCount > 0
                  ? "bg-rose-500/10 text-rose-700 border-rose-300 hover:bg-rose-500/20"
                  : profileHealth.warningAlertsCount > 0
                    ? "bg-amber-500/10 text-amber-700 border-amber-300 hover:bg-amber-500/20"
                    : "bg-emerald-500/10 text-emerald-700 border-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              {profileHealth.criticalAlertsCount > 0 ? (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {profileHealth.criticalAlertsCount} تنبيه امتثال حرج
                </>
              ) : profileHealth.warningAlertsCount > 0 ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {profileHealth.warningAlertsCount} تنبيه للمراجعة
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  ملف متوافق ومكتمل
                </>
              )}
            </button>
          </div>
        </div>

        <div className="px-6 pb-6 -mt-7 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          {/* Avatar & Key Info */}
          <div className="flex flex-col sm:flex-row sm:items-end gap-5">
            <div
              className={`relative group shrink-0 self-start ${canEdit ? "cursor-pointer" : ""}`}
              onClick={canEdit ? () => setIsAvatarModalOpen(true) : undefined}
            >
              {resolvedAvatarUrl || formData.avatarUrl || employee.avatarUrl ? (
                <img
                  src={resolvedAvatarUrl || formData.avatarUrl || employee.avatarUrl}
                  alt={employee.firstNameAr}
                  className={`h-24 w-24 rounded-3xl border-4 border-card object-cover shadow-md ring-2 ring-primary/20 transition-all ${canEdit ? "group-hover:opacity-80" : ""}`}
                />
              ) : (
                <div
                  className={`h-24 w-24 rounded-3xl border-4 border-card bg-primary/10 text-primary font-black text-2xl flex items-center justify-center shadow-md ring-2 ring-primary/20 transition-all select-none ${canEdit ? "group-hover:opacity-80" : ""}`}
                  aria-label={employee.firstNameAr}
                >
                  {(employee.firstNameAr || "م").slice(0, 2)}
                </div>
              )}
              {canEdit && (
                <div className="absolute inset-0 rounded-3xl bg-black/45 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera className="h-6 w-6" />
                  <span className="text-[9px] font-bold mt-1">تغيير الصورة</span>
                </div>
              )}
              <div
                className={`absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-card ${
                  employee.status === "active"
                    ? "bg-emerald-500"
                    : employee.status === "probation"
                      ? "bg-amber-500"
                      : employee.status === "on_leave"
                        ? "bg-blue-500"
                        : employee.status === "suspended"
                          ? "bg-orange-500"
                          : employee.status === "terminated"
                            ? "bg-rose-600"
                            : "bg-slate-400"
                }`}
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-2xl font-black text-foreground">
                  {language === "ar"
                    ? `${formData.firstNameAr || employee.firstNameAr} ${formData.lastNameAr || employee.lastNameAr}`
                    : `${formData.firstNameEn || employee.firstNameEn} ${formData.lastNameEn || employee.lastNameEn}`}
                </h2>
                <Badge
                  variant="outline"
                  className={`text-[11px] rounded-full px-3 py-0.5 font-bold ${
                    employee.status === "active"
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                      : employee.status === "probation"
                        ? "bg-amber-500/10 text-amber-700 border-amber-300"
                        : employee.status === "on_leave"
                          ? "bg-blue-500/10 text-blue-700 border-blue-300"
                          : employee.status === "suspended"
                            ? "bg-orange-500/10 text-orange-700 border-orange-300"
                            : employee.status === "terminated"
                              ? "bg-rose-500/10 text-rose-700 border-rose-300"
                              : "bg-muted text-muted-foreground border-border"
                  }`}
                >
                  {employee.status === "active"
                    ? "نشط على رأس العمل"
                    : employee.status === "probation"
                      ? "فترة التجربة"
                      : employee.status === "on_leave"
                        ? "في إجازة رسمية"
                        : employee.status === "suspended"
                          ? "موقوف عن العمل"
                          : employee.status === "terminated"
                            ? "منتهية خدمته"
                            : employee.status === "preboarding"
                              ? "ما قبل المباشرة"
                              : "مسودة"}
                </Badge>
                <Badge
                  variant="secondary"
                  className="text-[11px] rounded-full px-3 py-0.5 font-bold"
                >
                  {formData.jobGrade || employee.jobGrade || "غير محدد"}
                </Badge>
                <Badge
                  variant="outline"
                  className="text-[11px] rounded-full px-3 py-0.5 font-bold border-primary/30 text-primary"
                >
                  {formData.workType === "remote"
                    ? "🌐 عمل عن بعد"
                    : formData.workType === "hybrid"
                      ? "💼 عمل هجين"
                      : "🏢 حضور مكتبي"}
                </Badge>
              </div>

              <p className="text-xs text-muted-foreground font-medium flex flex-wrap items-center gap-1.5">
                {[formData.jobTitleAr || employee.jobTitleAr, formData.departmentName || employee.departmentName]
                  .filter((part) => Boolean(part && part.trim()))
                  .map((part, idx) => (
                    <React.Fragment key={idx}>
                      <span>{part}</span>
                      <span>•</span>
                    </React.Fragment>
                  ))}
                <span className="font-mono font-bold text-foreground">{employee.employeeNo}</span>
                {(formData.costCenter || employee.costCenter) && (
                  <>
                    <span>•</span>
                    <span className="text-primary font-bold">
                      {formData.costCenter || employee.costCenter}
                    </span>
                  </>
                )}
              </p>

              {/* 1-Click Copy Quick-Contact Bar */}
              <div
                data-testid="employee-quick-contact-bar"
                className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-0.5"
              >
                {employee.employeeNo && (
                  <button
                    type="button"
                    onClick={() => handleCopyField("employeeNo", "الرقم الوظيفي", employee.employeeNo)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 hover:bg-muted px-3 py-1 text-[11px] font-mono font-bold text-foreground transition-colors cursor-pointer"
                    title="نسخ الرقم الوظيفي"
                  >
                    <Hash className="h-3 w-3 text-primary" />
                    <span>{employee.employeeNo}</span>
                    {copiedField === "employeeNo" ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground" />
                    )}
                  </button>
                )}
                {(formData.email || employee.email) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyField("email", "البريد الإلكتروني", formData.email || employee.email)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 hover:bg-muted px-3 py-1 text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                    title="نسخ البريد الإلكتروني"
                  >
                    <Mail className="h-3 w-3 text-primary" />
                    <span dir="ltr">{formData.email || employee.email}</span>
                    {copiedField === "email" ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground" />
                    )}
                  </button>
                )}
                {(formData.phone || employee.phone) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyField("phone", "رقم الجوال", formData.phone || employee.phone)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 hover:bg-muted px-3 py-1 text-[11px] font-mono font-medium text-foreground transition-colors cursor-pointer"
                    title="نسخ رقم الجوال"
                  >
                    <Phone className="h-3 w-3 text-primary" />
                    <span dir="ltr">{formData.phone || employee.phone}</span>
                    {copiedField === "phone" ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Quick Photo Upload Trigger Button */}
          {canEdit && (
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAvatarModalOpen(true)}
                className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary h-9 px-3.5"
              >
                <Camera className="h-3.5 w-3.5 text-primary" />
                تغيير الصورة الرمزية
              </Button>
            </div>
          )}
        </div>

        {/* KPI Metric Overview Cards */}
        <div
          className={`grid grid-cols-2 ${canViewPayroll ? "sm:grid-cols-5" : "sm:grid-cols-3"} gap-3 pt-4 border-t border-border/60`}
        >
          {canViewPayroll && (
            <>
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs">
                <span className="text-muted-foreground font-bold">الراتب الأساسي</span>
                <p className="text-base font-black text-foreground mt-0.5 font-mono">
                  {(formData.basicSalary ?? employee.basicSalary ?? 0).toLocaleString()} ر.س
                </p>
              </div>
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs">
                <span className="text-muted-foreground font-bold">الراتب الإجمالي الشهري</span>
                <p className="text-base font-black text-primary mt-0.5 font-mono">
                  {(formData.totalSalary ?? employee.totalSalary ?? 0).toLocaleString()} ر.س
                </p>
              </div>
            </>
          )}
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs">
            <span className="text-muted-foreground font-bold">رصيد الإجازات المتاح</span>
            <p className="text-base font-black text-emerald-600 mt-0.5 font-mono">
              {empLeaveBalance ? `${empLeaveBalance.availableBalance} يوم` : "غير مسجل"}
            </p>
          </div>
          <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs">
            <span className="text-muted-foreground font-bold">مدة الخدمة في الشركة</span>
            <p className="text-base font-bold text-foreground mt-0.5">
              {profileHealth.tenureLabelAr}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleJumpToTab("overview", false)}
            data-testid="employee-live-completion-score"
            className="rounded-2xl border border-border/60 bg-muted/20 hover:bg-muted/40 p-3.5 text-xs col-span-2 sm:col-span-1 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-muted-foreground font-bold">اكتمال الملف 360°</span>
              {profileHealth.score === 100 ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <span className="text-[10px] font-bold text-primary">
                  {profileHealth.missingFields.length} متبقي
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    profileHealth.score >= 85
                      ? "bg-emerald-500"
                      : profileHealth.score >= 60
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  }`}
                  style={{ width: `${profileHealth.score}%` }}
                />
              </div>
              <span className="text-xs font-black text-foreground font-mono">
                {profileHealth.score}%
              </span>
            </div>
          </button>
        </div>
        </div>
      </div>

      {/* Comprehensive Responsive 8-Tab Content (Overview 360° + 7 Detailed Tabs) */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as EmployeeProfileTabKey)}
        className="w-full"
      >
        <div className="overflow-x-auto pb-1">
          <TabsList
            data-testid="employee-profile-tabs-list"
            className="inline-flex sm:flex sm:flex-wrap lg:grid lg:grid-cols-8 w-max sm:w-full h-auto gap-1 bg-muted/60 p-1.5 rounded-2xl border border-border/60"
          >
            <TabsTrigger
              value="overview"
              className="rounded-xl text-xs font-bold py-2.5 px-3 gap-1.5 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              نظرة شاملة 360°
            </TabsTrigger>
            <TabsTrigger
              value="identity"
              className="rounded-xl text-xs font-bold py-2.5 px-3 gap-1.5 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              <span>الهوية والعنوان</span>
              {(profileHealth.missingByTab.identity ?? 0) > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/20 px-1 text-[10px] font-black text-amber-700">
                  {profileHealth.missingByTab.identity}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="job"
              className="rounded-xl text-xs font-bold py-2.5 px-3 gap-1.5 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              <span>الوظيفة والعقد</span>
              {(profileHealth.missingByTab.job ?? 0) > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/20 px-1 text-[10px] font-black text-amber-700">
                  {profileHealth.missingByTab.job}
                </span>
              )}
            </TabsTrigger>
            {canViewFinancials && (
              <TabsTrigger
                value="compensation"
                className="rounded-xl text-xs font-bold py-2.5 px-3 gap-1.5 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
              >
                <span>الأجور والتأمينات</span>
                {(profileHealth.missingByTab.compensation ?? 0) > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500/15 px-1 text-[10px] font-black text-rose-700">
                    {profileHealth.missingByTab.compensation}
                  </span>
                )}
              </TabsTrigger>
            )}
            <TabsTrigger
              value="education"
              className="rounded-xl text-xs font-bold py-2.5 px-3 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              المؤهلات والشهادات
            </TabsTrigger>
            <TabsTrigger
              value="assets"
              className="rounded-xl text-xs font-bold py-2.5 px-3 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              العهد والأصول
            </TabsTrigger>
            <TabsTrigger
              value="documents"
              className="rounded-xl text-xs font-bold py-2.5 px-3 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              الخزينة الرقمية
            </TabsTrigger>
            <TabsTrigger
              value="activity"
              className="rounded-xl text-xs font-bold py-2.5 px-3 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs"
            >
              الإجازات والطلبات
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 0: Executive 360° Overview & Compliance Radar */}
        <TabsContent value="overview" className="pt-4 space-y-4">
          <EmployeeProfileOverviewPanel
            employee={{ ...employee, ...formData } as Employee}
            health={profileHealth}
            empMovements={empMovements}
            empAssignments={empAssignments}
            recentRequests={empRequests}
            leaveBalance={empLeaveBalance}
            canViewPayroll={canViewPayroll}
            canEdit={canEdit}
            onJumpToTab={handleJumpToTab}
          />
          <EmployeeExtendedRecordsPanel
            employee={{ ...employee, ...formData } as Employee}
            canManage={canManage}
            canManagePayrollHold={canEdit || canViewPayroll}
            onUpdated={() => {
              void refetchEmployee();
            }}
          />
        </TabsContent>

        {/* Tab 1: Identity, Civil & Saudi National Address */}
        <TabsContent value="identity" className="space-y-4 pt-4">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <User className="h-5 w-5 text-primary" />
                <h3 className="font-black text-sm text-foreground">
                  بيانات الهوية الشخصية، الرقم الوظيفي، البصمة، والأحوال المدنية
                </h3>
              </div>
              {isEditing && (
                <Badge variant="secondary" className="text-[10px] font-bold">
                  ترجمة تلقائية فورية للاسم الإنجليزي
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الرقم الوظيفي</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.employeeNo || ""}
                    onChange={(e) => setFormData({ ...formData, employeeNo: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-primary bg-primary/10 p-2.5 rounded-2xl">
                    {employee.employeeNo || "—"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">رقم البصمة (جهاز الحضور)</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.biometricId || ""}
                    onChange={(e) => setFormData({ ...formData, biometricId: e.target.value })}
                    placeholder="BIO-XXXX"
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-emerald-700 bg-emerald-500/10 p-2.5 rounded-2xl">
                    {employee.biometricId || "غير مربوط"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الاسم الأول (بالعربي) *</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.firstNameAr || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({
                        ...formData,
                        firstNameAr: val,
                        firstNameEn: transliterateArabicName(val) || formData.firstNameEn,
                      });
                    }}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.firstNameAr}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">اسم العائلة (بالعربي) *</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.lastNameAr || ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({
                        ...formData,
                        lastNameAr: val,
                        lastNameEn: transliterateArabicName(val) || formData.lastNameEn,
                      });
                    }}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.lastNameAr}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الاسم الأول (بالإنجليزية)</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.firstNameEn || ""}
                    onChange={(e) => setFormData({ ...formData, firstNameEn: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.firstNameEn || "—"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">اسم العائلة (بالإنجليزية)</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.lastNameEn || ""}
                    onChange={(e) => setFormData({ ...formData, lastNameEn: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.lastNameEn || "—"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">نوع الهوية</label>
                {isEditing ? (
                  <select
                    value={formData.identityType || "national_id"}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        identityType: e.target.value as Employee["identityType"],
                      })
                    }
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="national_id">هوية وطنية</option>
                    <option value="iqama">إقامة نظامية</option>
                    <option value="passport">جواز سفر</option>
                    <option value="border_number">رقم حدود</option>
                  </select>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.identityType === "iqama"
                      ? "إقامة نظامية"
                      : employee.identityType === "passport"
                        ? "جواز سفر"
                        : employee.identityType === "border_number"
                          ? "رقم حدود"
                          : "هوية وطنية"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  رقم الهوية / الإقامة / الوثيقة *
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.nationalIdOrIqama || ""}
                    onChange={(e) =>
                      setFormData({ ...formData, nationalIdOrIqama: e.target.value })
                    }
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.nationalIdOrIqama}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  تاريخ انتهاء الهوية / الإقامة
                </label>
                {isEditing ? (
                  <input
                    type="date"
                    value={formData.nationalIdExpiry || ""}
                    onChange={(e) => setFormData({ ...formData, nationalIdExpiry: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-bold text-emerald-600 bg-muted/20 p-2.5 rounded-2xl">
                    {employee.nationalIdExpiry || "غير مسجل"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  مرفق ملف الهوية / الإقامة
                </label>
                <input
                  ref={idDocUploadRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleUploadIdentityDoc(file);
                    e.target.value = "";
                  }}
                />
                <div className="flex items-center gap-2">
                  {latestIdentityDoc ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          let url = latestIdentityDoc.fileUrl;
                          if (url && !/^https?:\/\//i.test(url) && !url.startsWith("data:")) {
                            const signed = await createSignedDownloadUrl("employee-documents", url, {
                              expiresInSeconds: 3600,
                            });
                            url = signed.signedUrl;
                          }
                          if (url) window.open(url, "_blank", "noopener,noreferrer");
                          else toast.info("الوثيقة مسجّلة بدون رابط تحميل خارجي");
                        } catch {
                          toast.error("تعذر فتح ملف الوثيقة");
                        }
                      }}
                      className="h-10 flex-1 rounded-2xl text-xs font-bold gap-1.5 border-emerald-300 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span className="truncate">{latestIdentityDoc.titleAr}</span>
                    </Button>
                  ) : (
                    <span className="flex-1 text-xs text-muted-foreground bg-muted/20 px-3 py-2.5 rounded-2xl">
                      لا يوجد ملف مرفق بعد
                    </span>
                  )}
                  {(canManageDocuments(currentRole) || canEditHrProfile(currentRole)) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingIdDoc}
                      onClick={() => idDocUploadRef.current?.click()}
                      className="h-10 rounded-2xl text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer shrink-0"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingIdDoc ? "جارٍ الرفع..." : latestIdentityDoc ? "تحديث" : "رفع ملف"}
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الجنسية</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.nationality || ""}
                    onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.nationality}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الديانة</label>
                {isEditing ? (
                  <select
                    value={formData.religion || "مسلم"}
                    onChange={(e) => setFormData({ ...formData, religion: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="مسلم">مسلم</option>
                    <option value="غير مسلم">غير مسلم</option>
                    <option value="أخرى">أخرى</option>
                  </select>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.religion || "مسلم"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">مكان وتاريخ الميلاد</label>
                {isEditing ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="مكان الميلاد"
                      value={formData.birthPlace || ""}
                      onChange={(e) => setFormData({ ...formData, birthPlace: e.target.value })}
                      className="w-1/2 h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-semibold"
                    />
                    <input
                      type="date"
                      value={formData.birthDate || ""}
                      onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                      className="w-1/2 h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-mono"
                    />
                  </div>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.birthPlace || "—"} • {employee.birthDate || "—"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  الحالة الاجتماعية وعدد أفراد الأسرة
                </label>
                {isEditing ? (
                  <div className="flex gap-2">
                    <select
                      value={formData.maritalStatus || "single"}
                      onChange={(e) =>
                        setFormData({ ...formData, maritalStatus: e.target.value as MaritalStatus })
                      }
                      className="w-1/2 h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-bold"
                    >
                      <option value="single">أعزب</option>
                      <option value="married">متزوج</option>
                      <option value="divorced">مطلق</option>
                      <option value="widowed">أرمل</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={formData.dependentsCount ?? 0}
                      onChange={(e) =>
                        setFormData({ ...formData, dependentsCount: Number(e.target.value) })
                      }
                      className="w-1/2 h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold"
                    />
                  </div>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.maritalStatus === "married"
                      ? "متزوج"
                      : employee.maritalStatus === "divorced"
                        ? "مطلق"
                        : employee.maritalStatus === "widowed"
                          ? "أرمل"
                          : "أعزب"}{" "}
                    •{" "}
                    {employee.dependentsCount !== undefined && employee.dependentsCount !== null
                      ? `${employee.dependentsCount} أفراد أسرة`
                      : "0"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  البريد الإلكتروني الرسمي (النظام)
                </label>
                {isEditing ? (
                  <input
                    type="email"
                    value={formData.email || ""}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-medium text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.email}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">البريد الإلكتروني الشخصي</label>
                {isEditing ? (
                  <input
                    type="email"
                    value={formData.personalEmail || ""}
                    onChange={(e) => setFormData({ ...formData, personalEmail: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-mono font-medium text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.personalEmail || "غير مسجل"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  أرقام التواصل (الأساسي / الإضافي / العمل)
                </label>
                {isEditing ? (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="الجوال الأساسي"
                      value={formData.phone || ""}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-mono"
                    />
                    <input
                      type="text"
                      placeholder="جوال إضافي"
                      value={formData.secondaryPhone || ""}
                      onChange={(e) => setFormData({ ...formData, secondaryPhone: e.target.value })}
                      className="h-10 rounded-2xl border border-border/80 bg-muted/40 px-2.5 font-mono"
                    />
                  </div>
                ) : (
                  <p className="font-mono font-medium text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.phone || "—"}{" "}
                    {employee.secondaryPhone ? `• ${employee.secondaryPhone}` : ""}{" "}
                    {employee.workPhone ? `• تحويلة: ${employee.workPhone}` : ""}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Saudi National Address, Home Country Address & Emergency Contacts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Card 1: Saudi National Address (SPL) */}
            <div
              data-testid="employee-national-address-card"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <Home className="h-5 w-5 text-emerald-600" />
                  <h4 className="font-black text-xs text-foreground">
                    العنوان الوطني والمعلومات البريدية (SPL)
                  </h4>
                </div>
                {canEditSelfDetails && !isEditing && (
                  editingAddressCard === "national" ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingQuickCard}
                        onClick={() => void handleSaveAddressCard("national")}
                        data-testid="save-national-address-btn"
                        className="h-7 rounded-full text-[11px] font-bold px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      >
                        <Save className="h-3 w-3" />
                        حفظ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingAddressCard(null)}
                        className="h-7 rounded-full text-[11px] px-2"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingAddressCard("national")}
                      data-testid="edit-national-address-btn"
                      className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
                    >
                      <Edit className="h-3 w-3 text-primary" />
                      تعديل
                    </Button>
                  )
                )}
              </div>

              {isEditing || editingAddressCard === "national" ? (
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      العنوان المختصر (SPL)
                    </label>
                    <input
                      type="text"
                      value={formData.shortNationalAddress || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, shortNationalAddress: e.target.value.toUpperCase() })
                      }
                      placeholder="مثال: RRRD2929"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold uppercase focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">المدينة</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.city || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: formData.nationalAddress?.buildingNo || "",
                            street: formData.nationalAddress?.street || "",
                            district: formData.nationalAddress?.district || "",
                            city: e.target.value,
                            postalCode: formData.nationalAddress?.postalCode || "",
                            additionalNo: formData.nationalAddress?.additionalNo || "",
                          },
                        })
                      }
                      placeholder="الرياض / جدة"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">الحي</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.district || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: formData.nationalAddress?.buildingNo || "",
                            street: formData.nationalAddress?.street || "",
                            district: e.target.value,
                            city: formData.nationalAddress?.city || "",
                            postalCode: formData.nationalAddress?.postalCode || "",
                            additionalNo: formData.nationalAddress?.additionalNo || "",
                          },
                        })
                      }
                      placeholder="اسم الحي"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">اسم الشارع</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.street || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: formData.nationalAddress?.buildingNo || "",
                            street: e.target.value,
                            district: formData.nationalAddress?.district || "",
                            city: formData.nationalAddress?.city || "",
                            postalCode: formData.nationalAddress?.postalCode || "",
                            additionalNo: formData.nationalAddress?.additionalNo || "",
                          },
                        })
                      }
                      placeholder="اسم الشارع"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">رقم المبنى</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.buildingNo || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: e.target.value,
                            street: formData.nationalAddress?.street || "",
                            district: formData.nationalAddress?.district || "",
                            city: formData.nationalAddress?.city || "",
                            postalCode: formData.nationalAddress?.postalCode || "",
                            additionalNo: formData.nationalAddress?.additionalNo || "",
                          },
                        })
                      }
                      placeholder="4 أرقام"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">الرمز البريدي</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.postalCode || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: formData.nationalAddress?.buildingNo || "",
                            street: formData.nationalAddress?.street || "",
                            district: formData.nationalAddress?.district || "",
                            city: formData.nationalAddress?.city || "",
                            postalCode: e.target.value,
                            additionalNo: formData.nationalAddress?.additionalNo || "",
                          },
                        })
                      }
                      placeholder="5 أرقام"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">الرقم الإضافي</label>
                    <input
                      type="text"
                      value={formData.nationalAddress?.additionalNo || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          nationalAddress: {
                            buildingNo: formData.nationalAddress?.buildingNo || "",
                            street: formData.nationalAddress?.street || "",
                            district: formData.nationalAddress?.district || "",
                            city: formData.nationalAddress?.city || "",
                            postalCode: formData.nationalAddress?.postalCode || "",
                            additionalNo: e.target.value,
                          },
                        })
                      }
                      placeholder="4 أرقام"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1 col-span-2">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      عنوان الإقامة الحالي (تفصيلي)
                    </label>
                    <input
                      type="text"
                      value={formData.currentResidenceAddress || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, currentResidenceAddress: e.target.value })
                      }
                      placeholder="مثال: حي الزهراء، شارع الأمير سلطان، شقة 12"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-muted/20 p-3 rounded-2xl col-span-2">
                    <span className="text-[10px] text-muted-foreground font-bold block">
                      العنوان الوطني المختصر وعنوان الإقامة الحالي
                    </span>
                    <span className="font-mono font-black text-primary">
                      {employee.shortNationalAddress || "—"}
                    </span>{" "}
                    <span className="font-bold text-foreground">
                      {employee.currentResidenceAddress ? `• ${employee.currentResidenceAddress}` : ""}
                    </span>
                  </div>
                  <div className="bg-muted/20 p-3 rounded-2xl">
                    <span className="text-[10px] text-muted-foreground font-bold block">
                      المدينة والحي
                    </span>
                    <span className="font-bold text-foreground">
                      {employee.nationalAddress?.city || employee.nationalAddress?.district
                        ? `${employee.nationalAddress?.city || "—"} - ${employee.nationalAddress?.district || "—"}`
                        : "غير مسجل"}
                    </span>
                  </div>
                  <div className="bg-muted/20 p-3 rounded-2xl">
                    <span className="text-[10px] text-muted-foreground font-bold block">
                      اسم الشارع
                    </span>
                    <span className="font-bold text-foreground">
                      {employee.nationalAddress?.street || "غير مسجل"}
                    </span>
                  </div>
                  <div className="bg-muted/20 p-3 rounded-2xl">
                    <span className="text-[10px] text-muted-foreground font-bold block">
                      رقم المبنى
                    </span>
                    <span className="font-mono font-black text-primary">
                      {employee.nationalAddress?.buildingNo || "—"}
                    </span>
                  </div>
                  <div className="bg-muted/20 p-3 rounded-2xl">
                    <span className="text-[10px] text-muted-foreground font-bold block">
                      الرمز البريدي والإضافي
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {employee.nationalAddress?.postalCode || "—"} -{" "}
                      {employee.nationalAddress?.additionalNo || "—"}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Card 2: Home Country Address */}
            <div
              data-testid="employee-home-address-card"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <Globe className="h-5 w-5 text-blue-600" />
                  <h4 className="font-black text-xs text-foreground">
                    عنوان الإقامة في البلد الأم
                  </h4>
                </div>
                {canEditSelfDetails && !isEditing && (
                  editingAddressCard === "home" ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingQuickCard}
                        onClick={() => void handleSaveAddressCard("home")}
                        data-testid="save-home-address-btn"
                        className="h-7 rounded-full text-[11px] font-bold px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      >
                        <Save className="h-3 w-3" />
                        حفظ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingAddressCard(null)}
                        className="h-7 rounded-full text-[11px] px-2"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingAddressCard("home")}
                      data-testid="edit-home-address-btn"
                      className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
                    >
                      <Edit className="h-3 w-3 text-primary" />
                      تعديل
                    </Button>
                  )
                )}
              </div>

              {isEditing || editingAddressCard === "home" ? (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground">الدولة</label>
                      <input
                        type="text"
                        value={formData.homeCountryAddress?.country || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            homeCountryAddress: {
                              ...formData.homeCountryAddress,
                              country: e.target.value,
                            },
                          })
                        }
                        placeholder="مثال: مصر / الأردن / السعودية"
                        className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-muted-foreground">المدينة</label>
                      <input
                        type="text"
                        value={formData.homeCountryAddress?.city || ""}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            homeCountryAddress: {
                              ...formData.homeCountryAddress,
                              city: e.target.value,
                            },
                          })
                        }
                        placeholder="اسم المدينة"
                        className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      العنوان التفصيلي
                    </label>
                    <input
                      type="text"
                      value={formData.homeCountryAddress?.detailedAddress || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homeCountryAddress: {
                            ...formData.homeCountryAddress,
                            detailedAddress: e.target.value,
                          },
                        })
                      }
                      placeholder="المنطقة، الشارع، رقم العمارة"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      هاتف البلد الأم
                    </label>
                    <input
                      type="tel"
                      value={formData.homeCountryAddress?.phone || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homeCountryAddress: {
                            ...formData.homeCountryAddress,
                            phone: e.target.value,
                          },
                        })
                      }
                      placeholder="+20 / +962 ..."
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">الدولة والمدينة:</span>
                    <span className="font-bold text-foreground">
                      {employee.homeCountryAddress?.country || "غير مسجل"}{" "}
                      {employee.homeCountryAddress?.city ? `- ${employee.homeCountryAddress.city}` : ""}
                    </span>
                  </div>
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">العنوان التفصيلي:</span>
                    <span className="font-bold text-foreground truncate max-w-[180px]">
                      {employee.homeCountryAddress?.detailedAddress || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">هاتف البلد الأم:</span>
                    <span className="font-mono font-bold text-primary">
                      {employee.homeCountryAddress?.phone || "—"}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Card 3: Emergency Contact */}
            <div
              data-testid="employee-emergency-contact-card"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <HeartPulse className="h-5 w-5 text-destructive" />
                  <h4 className="font-black text-xs text-foreground">
                    جهة اتصال الطوارئ (Emergency Contact)
                  </h4>
                </div>
                {canEditSelfDetails && !isEditing && (
                  editingAddressCard === "emergency" ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingQuickCard}
                        onClick={() => void handleSaveAddressCard("emergency")}
                        data-testid="save-emergency-contact-btn"
                        className="h-7 rounded-full text-[11px] font-bold px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                      >
                        <Save className="h-3 w-3" />
                        حفظ
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingAddressCard(null)}
                        className="h-7 rounded-full text-[11px] px-2"
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingAddressCard("emergency")}
                      data-testid="edit-emergency-contact-btn"
                      className="h-7 rounded-full text-[11px] font-bold px-2.5 gap-1"
                    >
                      <Edit className="h-3 w-3 text-primary" />
                      تعديل
                    </Button>
                  )
                )}
              </div>

              {isEditing || editingAddressCard === "emergency" ? (
                <div className="space-y-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      اسم جهة الاتصال
                    </label>
                    <input
                      type="text"
                      value={formData.emergencyContact?.name || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          emergencyContact: {
                            name: e.target.value,
                            relation: formData.emergencyContact?.relation || "",
                            phone: formData.emergencyContact?.phone || "",
                          },
                        })
                      }
                      placeholder="مثال: عبدالله الغامدي"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">صلة القرابة</label>
                    <input
                      type="text"
                      value={formData.emergencyContact?.relation || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          emergencyContact: {
                            name: formData.emergencyContact?.name || "",
                            relation: e.target.value,
                            phone: formData.emergencyContact?.phone || "",
                          },
                        })
                      }
                      placeholder="أب / أخ / زوجة / قريب"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-muted-foreground">
                      رقم الهاتف المباشر
                    </label>
                    <input
                      type="tel"
                      value={formData.emergencyContact?.phone || ""}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          emergencyContact: {
                            name: formData.emergencyContact?.name || "",
                            relation: formData.emergencyContact?.relation || "",
                            phone: e.target.value,
                          },
                        })
                      }
                      placeholder="05xxxxxxxx"
                      className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 px-2.5 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">اسم جهة الاتصال:</span>
                    <span className="font-bold text-foreground">
                      {employee.emergencyContact?.name || "غير مسجل"}
                    </span>
                  </div>
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">صلة القرابة:</span>
                    <span className="font-bold text-foreground">
                      {employee.emergencyContact?.relation || "—"}
                    </span>
                  </div>
                  <div className="flex justify-between bg-muted/20 p-3 rounded-2xl">
                    <span className="text-muted-foreground font-bold">رقم الهاتف المباشر:</span>
                    <span className="font-mono font-bold text-primary">
                      {employee.emergencyContact?.phone || "—"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 2: Job Structure, Qiwa Contract & Career */}
        <TabsContent value="job" className="space-y-4 pt-4">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-border/60 pb-3">
              <Briefcase className="h-5 w-5 text-primary" />
              <h3 className="font-black text-sm text-foreground">
                بيانات العمل، الهيكل التنظيمي، التواريخ الوظيفية، والخبرة
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">المنطقة الإدارية</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.region || ""}
                    onChange={(e) => setFormData({ ...formData, region: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.region || "منطقة الرياض"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الفرع / موقع العمل</label>
                {isEditing ? (
                  <select
                    value={formData.workLocationId}
                    onChange={(e) => setFormData({ ...formData, workLocationId: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {workLocations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.nameAr}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.workLocationName || "المركز الرئيسي"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">القسم الرئيسي والمسار</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.mainDepartment || ""}
                    onChange={(e) => setFormData({ ...formData, mainDepartment: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.mainDepartment || employee.departmentName || "—"} •{" "}
                    {employee.careerTrack || "—"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">القسم / الإدارة</label>
                {isEditing ? (
                  <select
                    value={formData.departmentId}
                    onChange={(e) => setFormData({ ...formData, departmentId: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    {orgUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nameAr}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.departmentName}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">المسمى الوظيفي والوظيفة الحالية</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.jobTitleAr || ""}
                    onChange={(e) => setFormData({ ...formData, jobTitleAr: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.jobTitleAr}{" "}
                    {employee.currentRoleName ? `(${employee.currentRoleName})` : ""}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">التخصص والقطاع</label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.specialization || ""}
                    onChange={(e) => setFormData({ ...formData, specialization: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.specialization || "—"} • {employee.sector || "القطاع الخاص"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  الدرجة الوظيفية (Job Grade)
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={formData.jobGrade || ""}
                    onChange={(e) => setFormData({ ...formData, jobGrade: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                ) : (
                  <p className="font-bold text-primary bg-primary/10 p-2.5 rounded-2xl">
                    {employee.jobGrade || "غير مسجل"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">المدير المباشر</label>
                {isEditing ? (
                  <select
                    value={formData.managerId || ""}
                    onChange={(e) => setFormData({ ...formData, managerId: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="">بدون مدير مباشر</option>
                    {employees
                      .filter((e) => e.id !== employee.id)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.firstNameAr} {e.lastNameAr} ({e.jobTitleAr})
                        </option>
                      ))}
                  </select>
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.managerName || "لا يوجد مدير مباشر"}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  تاريخ التعيين وتاريخ المباشرة
                </label>
                <p className="font-mono font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                  تعيين: {employee.hireDate || "—"} • مباشرة:{" "}
                  {employee.joiningDate || employee.hireDate || "—"}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  الخبرة، فترة التجربة، ودخول المملكة
                </label>
                <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                  خبرة {employee.experienceYears ?? 0} سنة • تجربة {employee.probationDays ?? 90} يوم
                  {employee.kingdomEntryDate ? ` • دخول: ${employee.kingdomEntryDate}` : ""}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">آخر مؤهل دراسي</label>
                <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                  {employee.highestQualification || employee.educationDegree || "غير مسجل"}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">احتساب الإجازة السنوية</label>
                <p className="font-bold text-emerald-700 bg-emerald-500/10 p-2.5 rounded-2xl">
                  {employee.annualLeaveCalculation || "من تاريخ المباشرة"}
                </p>
              </div>
            </div>
          </div>

          {/* Assigned Work Schedule & Shift Timings Card */}
          <EmployeeWorkScheduleCard
            schedule={resolvedWorkSchedule}
            editable={canEdit}
            shifts={shifts}
            selectedShiftId={formData.shiftId || employee.shiftId || ""}
            onSelectShift={(nextId) => void handleQuickShiftChange(nextId)}
            testId="profile-work-schedule-card"
          />

          {/* Contract & Working Hours Regulation Details Card */}
          <div
            data-testid="employee-contract-card"
            className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-emerald-600" />
                <h3 className="font-black text-sm text-foreground">
                  تفاصيل العقد، تنظيم أوقات العمل، الراحة الأسبوعية، وبنود منصة قوى
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="text-[11px] font-bold border-primary/30 text-primary">
                  {(formData.contractDurationType || employee.contractDurationType) === "ajeer"
                    ? "عقد أجير (بدون إجازة سنوية)"
                    : (formData.contractDurationType || employee.contractDurationType) === "indefinite"
                      ? "عقد غير محدد المدة"
                      : (formData.contractDurationType || employee.contractDurationType) === "part_time"
                        ? "عقد عمل جزئي"
                        : (formData.contractDurationType || employee.contractDurationType) === "seasonal"
                          ? "عقد موسمي"
                          : "عقد محدد المدة"}
                </Badge>
                <Badge
                  variant="outline"
                  className={`text-[11px] font-bold ${
                    (formData.contractAutoRenew ?? employee.contractAutoRenew ?? true)
                      ? "border-emerald-300 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border/80 text-muted-foreground"
                  }`}
                >
                  {(formData.contractAutoRenew ?? employee.contractAutoRenew ?? true)
                    ? "تجديد تلقائي مفعّل ✓"
                    : "تجديد يدوي"}
                </Badge>
                {canEdit && !isEditing && (
                  isEditingContractCard ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSavingQuickCard}
                        onClick={() => void handleSaveContractCard()}
                        data-testid="save-contract-card-btn"
                        className="h-8 rounded-full text-xs font-bold px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                      >
                        <Save className="h-3.5 w-3.5" />
                        حفظ تعديلات العقد
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setIsEditingContractCard(false);
                          setContractEditFile(null);
                        }}
                        className="h-8 rounded-full text-xs font-bold px-3"
                      >
                        إلغاء
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setIsEditingContractCard(true)}
                        data-testid="edit-contract-card-btn"
                        className="h-8 rounded-full text-xs font-bold px-3 gap-1.5"
                      >
                        <Edit className="h-3.5 w-3.5 text-primary" />
                        تعديل العقد
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleOpenNewContractModal()}
                        data-testid="add-new-contract-btn"
                        className="h-8 rounded-full text-xs font-bold px-3.5 gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        إضافة عقد / تجديد تلقائي (2 في 1)
                      </Button>
                    </>
                  )
                )}
              </div>
            </div>

            {/* Proactive Saudi Labor Law Article 109 / Article 55 Smart Alert Banner */}
            {(contractRenewalScan.leaveUpgradedTo30ByLaw ||
              contractRenewalScan.article55TriggersIndefinite) && (
              <div
                data-testid="contract-labor-law-alert"
                className="rounded-2xl border border-amber-300/80 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-black">
                    <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>تنبيه نظام العمل السعودي — فحص الخدمة والعقود السابقة</span>
                  </div>
                  {contractRenewalScan.leaveUpgradedTo30ByLaw && (
                    <p className="font-semibold">
                      أتم الموظف {contractRenewalScan.totalServiceYears} سنوات خدمة متصلة منذ{" "}
                      {contractRenewalScan.earliestStartDate} — يستحق الترقية التلقائية إلى{" "}
                      <strong>30 يوماً سنوياً</strong> وفق المادة (109) من نظام العمل.
                    </p>
                  )}
                  {contractRenewalScan.article55NoticeAr && (
                    <p className="font-semibold">{contractRenewalScan.article55NoticeAr}</p>
                  )}
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleOpenNewContractModal("auto_renewal")}
                    className="rounded-full text-xs font-bold h-8 px-4 bg-amber-600 hover:bg-amber-700 text-white shrink-0 gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    تشغيل التجديد التلقائي الذكي
                  </Button>
                )}
              </div>
            )}

            {isEditing || isEditingContractCard ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">نوع مدة العقد</label>
                    <select
                      value={formData.contractDurationType || "fixed_term"}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          contractDurationType: e.target.value as Employee["contractDurationType"],
                        })
                      }
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="fixed_term">عقد محدد المدة</option>
                      <option value="indefinite">عقد غير محدد المدة</option>
                      <option value="part_time">عمل جزئي</option>
                      <option value="seasonal">عقد موسمي</option>
                      <option value="ajeer">عقد أجير (بدون إجازة سنوية)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">
                      رقم العقد الموحد في قوى (QIWA ID)
                    </label>
                    <input
                      type="text"
                      value={formData.qiwaContractNo || ""}
                      onChange={(e) => setFormData({ ...formData, qiwaContractNo: e.target.value })}
                      placeholder="مثال: QIWA-2026-00914"
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">تاريخ بداية العقد</label>
                    <input
                      type="date"
                      value={formData.contractStartDate || ""}
                      onChange={(e) => setFormData({ ...formData, contractStartDate: e.target.value })}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">تاريخ نهاية العقد</label>
                    <input
                      type="date"
                      disabled={formData.contractDurationType === "indefinite"}
                      value={
                        formData.contractDurationType === "indefinite"
                          ? ""
                          : formData.contractEndDate || ""
                      }
                      onChange={(e) => setFormData({ ...formData, contractEndDate: e.target.value })}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold disabled:opacity-50 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">
                      لائحة الإجازة السنوية (مرتبطة بلائحة النظام — م109)
                    </label>
                    <select
                      data-testid="contract-edit-leave-policy-select"
                      disabled={formData.contractDurationType === "ajeer"}
                      value={
                        formData.contractDurationType === "ajeer"
                          ? "AJEER_ZERO"
                          : contractEditLeaveOptions.find(
                              (opt) =>
                                (formData.annualLeavePolicyId &&
                                  opt.id === formData.annualLeavePolicyId) ||
                                opt.daysPerYear === Number(formData.contractAnnualLeaveDays ?? 21),
                            )?.id ||
                            contractEditLeaveOptions[0]?.id ||
                            ""
                      }
                      onChange={(e) => {
                        const chosen = contractEditLeaveOptions.find((o) => o.id === e.target.value);
                        if (chosen) {
                          setFormData({
                            ...formData,
                            contractAnnualLeaveDays: chosen.daysPerYear,
                            annualLeavePolicy: chosen.shortLabelAr,
                            annualLeavePolicyId: chosen.id,
                            annualLeavePolicyCode: chosen.code,
                          });
                        }
                      }}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                    >
                      {contractEditLeaveOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.labelAr}
                          {opt.isRecommended ? " ★ موصى به" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">التجديد التلقائي للعقد</label>
                    <label className="flex items-center justify-between gap-2 h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 cursor-pointer">
                      <span className="font-bold text-foreground">
                        {formData.contractAutoRenew ?? true ? "تجديد تلقائي مفعّل" : "تجديد يدوي"}
                      </span>
                      <input
                        type="checkbox"
                        checked={formData.contractAutoRenew ?? true}
                        onChange={(e) =>
                          setFormData({ ...formData, contractAutoRenew: e.target.checked })
                        }
                        className="h-4 w-4 accent-emerald-600 rounded"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">أيام العمل الأسبوعية</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={formData.weeklyWorkDays ?? 5}
                      onChange={(e) => {
                        const wd = Math.min(6, Math.max(1, Number(e.target.value || 5)));
                        setFormData({
                          ...formData,
                          weeklyWorkDays: wd,
                          weeklyRestDays: Math.max(1, 7 - wd),
                        });
                      }}
                      className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">ساعات العمل المعتمدة</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={48}
                        value={formData.standardWorkHoursCount ?? 8}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            standardWorkHoursCount: Number(e.target.value || 8),
                          })
                        }
                        className="w-20 h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold"
                      />
                      <select
                        value={formData.workHoursStandard || "daily"}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            workHoursStandard: e.target.value as "daily" | "weekly",
                          })
                        }
                        className="flex-1 h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold"
                      >
                        <option value="daily">ساعة يومياً</option>
                        <option value="weekly">ساعة أسبوعياً</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">مرفق نسخة العقد (PDF / صورة)</label>
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      onChange={(e) => setContractEditFile(e.target.files?.[0] || null)}
                      className="w-full h-10 rounded-2xl border border-dashed border-primary/50 bg-primary/5 px-2.5 py-2 text-[11px] font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">بنود العقد الإضافية (منصة قوى)</label>
                    <textarea
                      rows={3}
                      value={formData.qiwaContractClauses || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, qiwaContractClauses: e.target.value })
                      }
                      placeholder="بنود عدم المنافسة، السرية، بدلات إضافية أو شروط خاصة..."
                      className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">ملاحظات العقد</label>
                    <textarea
                      rows={3}
                      value={formData.contractNotes || ""}
                      onChange={(e) => setFormData({ ...formData, contractNotes: e.target.value })}
                      placeholder="أي ملاحظات إدارية حول تجديد أو تعديل العقد..."
                      className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">
                      رقم العقد الموحد في قوى (QIWA ID)
                    </label>
                    <p className="font-mono font-bold text-emerald-600 bg-muted/20 p-2.5 rounded-2xl">
                      {employee.qiwaContractNo || "غير مسجل"}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">تاريخ بداية العقد ونهايته</label>
                    <p className="font-mono font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                      {employee.contractStartDate || employee.hireDate} ➔{" "}
                      {employee.contractDurationType === "indefinite"
                        ? "عقد غير محدد المدة"
                        : employee.contractEndDate || "غير محدد"}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">استحقاق الإجازة السنوية بالعقد</label>
                    <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                      {employee.contractDurationType === "ajeer"
                        ? "0 يوم (نظام أجير لا يمنح إجازة سنوية)"
                        : `${employee.contractAnnualLeaveDays ?? 21} يوماً (${employee.annualLeavePolicy || "لائحة العمل"})`}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">تنظيم أوقات العمل والراحة</label>
                    <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                      {employee.weeklyWorkDays ?? 5} أيام عمل /{" "}
                      <span className="text-emerald-700">
                        {employee.weeklyRestDays ?? Math.max(0, 7 - (employee.weeklyWorkDays ?? 5))} أيام راحة
                      </span>{" "}
                      • {employee.standardWorkHoursCount ?? 8} ساعات (
                      {employee.workHoursStandard === "weekly" ? "أسبوعياً" : "يومياً"})
                    </p>
                  </div>
                </div>

                {(employee.qiwaContractClauses ||
                  employee.contractNotes ||
                  employee.contractAttachmentName) && (
                  <div className="rounded-2xl bg-muted/20 border border-border/60 p-4 space-y-2 text-xs">
                    {employee.qiwaContractClauses && (
                      <div>
                        <span className="font-black text-foreground block mb-1">
                          بنود العقد المدرجة (منصة قوى):
                        </span>
                        <p className="whitespace-pre-line text-muted-foreground leading-relaxed">
                          {employee.qiwaContractClauses}
                        </p>
                      </div>
                    )}
                    {employee.contractNotes && (
                      <div className="pt-1">
                        <span className="font-bold text-foreground">ملاحظات العقد: </span>
                        <span className="text-muted-foreground">{employee.contractNotes}</span>
                      </div>
                    )}
                    {employee.contractAttachmentName && (
                      <div className="pt-1 flex items-center justify-between gap-2 text-primary font-bold">
                        <span className="inline-flex items-center gap-2">
                          <FileText className="h-4 w-4" />
                          مرفق العقد المرفوع: {employee.contractAttachmentName}
                        </span>
                        {(employee.contractAttachmentStoragePath || employee.contractAttachmentUrl) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void handleOpenAttachment(
                                employee.contractAttachmentStoragePath,
                                employee.contractAttachmentUrl,
                              )
                            }
                            className="h-7 rounded-full text-[11px] font-bold gap-1 px-2.5"
                          >
                            <Eye className="h-3 w-3" />
                            معاينة
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Contract History List */}
            {employee.contractHistory && employee.contractHistory.length > 0 && (
              <div className="border-t border-border/60 pt-4 space-y-2.5">
                <h4 className="text-xs font-black text-foreground flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  سجل العقود السابقة والمجددة ({employee.contractHistory.length})
                </h4>
                <div className="space-y-2">
                  {employee.contractHistory.map((ctr) => (
                    <div
                      key={ctr.id}
                      className="rounded-2xl border border-border/60 bg-muted/20 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-foreground">
                            {ctr.qiwaContractNo || "عقد سابق"}
                          </span>
                          <Badge variant="secondary" className="text-[10px] rounded-full">
                            {ctr.status === "renewed"
                              ? "مُجدَّد"
                              : ctr.status === "expired"
                                ? "منتهي"
                                : "مؤرشف"}
                          </Badge>
                          {typeof ctr.annualLeaveDays === "number" && (
                            <Badge variant="outline" className="text-[10px] rounded-full border-sky-300 text-sky-700">
                              إجازة: {ctr.annualLeaveDays} يوماً
                            </Badge>
                          )}
                          {ctr.autoRenew && (
                            <Badge variant="outline" className="text-[10px] rounded-full border-emerald-300 text-emerald-700">
                              تجديد تلقائي
                            </Badge>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-muted-foreground block">
                          {ctr.startDate || "—"} ➔{" "}
                          {ctr.contractDurationType === "indefinite"
                            ? "غير محدد المدة"
                            : ctr.endDate || "—"}
                        </span>
                      </div>
                      {(ctr.attachmentStoragePath || ctr.attachmentUrl) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void handleOpenAttachment(ctr.attachmentStoragePath, ctr.attachmentUrl)
                          }
                          className="h-7 rounded-full text-[11px] font-bold gap-1"
                        >
                          <Eye className="h-3 w-3 text-primary" />
                          نسخة العقد
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Onboarding & Probation Period Regulation Card (Article 53 — 90/180 Days) */}
          <EmployeeProbationRegulationCard
            employee={employee}
            canEdit={canEdit}
            setupState={basicDataSetupState}
            onQuickSavePatch={handleQuickSavePatch}
          />

          {/* Career Movements & Effective-Dated Assignment History */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <GitCommit className="h-5 w-5 text-purple-600" />
                <h3 className="font-black text-sm text-foreground">
                  سجل التنقلات والتاريخ الوظيفي المؤرخ (Career Movements & History)
                </h3>
              </div>
              <Badge variant="outline" className="text-[11px] font-mono">
                {empAssignments.length} تعيينات مسجلة
              </Badge>
            </div>

            {/* Future Scheduled Movements Warning Card */}
            {empMovements.filter((m) => m.status === "scheduled").length > 0 && (
              <div className="p-3.5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-400">
                  <Calendar className="h-4 w-4" />
                  حركات وظيفية معتمدة مجدولة مستقبلاً (تنتظر تاريخ السريان):
                </div>
                <div className="space-y-1.5">
                  {empMovements
                    .filter((m) => m.status === "scheduled")
                    .map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-xs bg-background/80 p-2 rounded-xl border border-purple-200/50">
                        <div>
                          <span className="font-bold font-mono text-purple-600 mr-1.5">{m.movementNumber}</span>
                          <span className="font-bold">{m.reason}</span>
                          <span className="text-muted-foreground mr-2">({m.movementType})</span>
                        </div>
                        <Badge variant="secondary" className="bg-purple-100 text-purple-800 text-[10px] font-mono">
                          سريان: {m.effectiveDate}
                        </Badge>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Chronological Assignment History Timeline */}
            <div className="space-y-3 pt-1">
              <h4 className="text-xs font-black text-foreground">التسلسل الزمني للتعيينات والترقيات:</h4>
              {empAssignments.length === 0 ? (
                <div className="p-4 rounded-2xl bg-muted/20 text-xs text-muted-foreground text-center">
                  التعيين الحالي: {employee.departmentName || "—"} / {employee.jobTitleAr || "—"} (تاريخ المباشرة: {employee.hireDate})
                </div>
              ) : (
                <div className="space-y-2.5">
                  {empAssignments.map((assign, idx) => (
                    <div
                      key={assign.id || idx}
                      className={`p-3.5 rounded-2xl border text-xs transition-colors ${
                        assign.isCurrent
                          ? "bg-emerald-50/30 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-800"
                          : "bg-muted/30 border-border/60 text-muted-foreground"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground">
                            {assign.positionTitle || employee.jobTitleAr}
                          </span>
                          <span className="text-muted-foreground">•</span>
                          <span className="font-semibold text-foreground">
                            {assign.departmentName || employee.departmentName}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {assign.isCurrent && (
                            <Badge className="bg-emerald-600 text-white text-[10px]">
                              التعيين الحالي
                            </Badge>
                          )}
                          <span className="font-mono text-[11px]">
                            {assign.effectiveFrom} ➔ {assign.effectiveTo || "مستمر"}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
                        {assign.managerName && <span>المدير: {assign.managerName}</span>}
                        {assign.locationName && <span>الموقع: {assign.locationName}</span>}
                        {assign.changeReason && <span className="text-foreground/80 font-medium">السبب: {assign.changeReason}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Compensation, GOSI & Banking (Strictly restricted to Payroll/HR or Own Profile) */}
        {canViewFinancials && (
        <TabsContent value="compensation" className="space-y-4 pt-4">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-primary" />
                <h3 className="font-black text-sm text-foreground">
                  تفاصيل البيانات المالية، البدلات، الاستقطاعات، والبيانات البنكية (WPS & GOSI)
                </h3>
              </div>
              {employee.lockBankData && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold bg-amber-500/10 text-amber-700 border-amber-400"
                >
                  🔒 تعديل البيانات البنكية محظور
                </Badge>
              )}
            </div>

            {(() => {
              const displayBasic = isEditing
                ? Number(formData.basicSalary ?? employee.basicSalary ?? 0)
                : Number(employee.basicSalary ?? 0);
              const displayHousing = isEditing
                ? Number(formData.housingAllowance ?? employee.housingAllowance ?? 0)
                : Number(employee.housingAllowance ?? 0);
              const displayTransport = isEditing
                ? Number(formData.transportAllowance ?? employee.transportAllowance ?? 0)
                : Number(employee.transportAllowance ?? 0);
              const displayCustomSum = (
                (isEditing ? formData.customAllowances : employee.customAllowances) ?? []
              ).reduce((s, item) => s + (Number(item?.amount) || 0), 0);
              const displayOther = Math.max(
                Number(isEditing ? (formData.otherAllowances ?? 0) : (employee.otherAllowances ?? 0)),
                displayCustomSum,
              );
              const computedGross = displayBasic + displayHousing + displayTransport + displayOther;
              const displayTotal = computedGross > 0 ? computedGross : Number(employee.totalSalary ?? 0);

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">الراتب الأساسي (ر.س) *</label>
                    {isEditing ? (
                      <input
                        type="number"
                        dir="ltr"
                        min={0}
                        value={formData.basicSalary ?? ""}
                        onChange={(e) => {
                          const b = Math.max(0, Number(e.target.value) || 0);
                          const h = Number(formData.housingAllowance ?? 0);
                          const tr = Number(formData.transportAllowance ?? 0);
                          setFormData({
                            ...formData,
                            basicSalary: b,
                            totalSalary: b + h + tr + displayOther,
                          });
                        }}
                        className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-black text-right focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    ) : (
                      <p className="font-mono font-black text-foreground bg-muted/20 p-2.5 rounded-2xl text-sm">
                        {displayBasic.toLocaleString()} ر.س
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">بدل السكن (25%)</label>
                    {isEditing ? (
                      <input
                        type="number"
                        dir="ltr"
                        min={0}
                        value={formData.housingAllowance ?? 0}
                        onChange={(e) => {
                          const h = Math.max(0, Number(e.target.value) || 0);
                          const b = Number(formData.basicSalary ?? 0);
                          const tr = Number(formData.transportAllowance ?? 0);
                          setFormData({
                            ...formData,
                            housingAllowance: h,
                            totalSalary: b + h + tr + displayOther,
                          });
                        }}
                        className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold text-right text-emerald-700 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    ) : (
                      <p className="font-mono font-bold text-emerald-600 bg-muted/20 p-2.5 rounded-2xl">
                        +{displayHousing.toLocaleString()} ر.س
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">بدل النقل والمواصلات</label>
                    {isEditing ? (
                      <input
                        type="number"
                        dir="ltr"
                        min={0}
                        value={formData.transportAllowance ?? 0}
                        onChange={(e) => {
                          const tr = Math.max(0, Number(e.target.value) || 0);
                          const b = Number(formData.basicSalary ?? 0);
                          const h = Number(formData.housingAllowance ?? 0);
                          setFormData({
                            ...formData,
                            transportAllowance: tr,
                            totalSalary: b + h + tr + displayOther,
                          });
                        }}
                        className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold text-right text-emerald-700 focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    ) : (
                      <p className="font-mono font-bold text-emerald-600 bg-muted/20 p-2.5 rounded-2xl">
                        +{displayTransport.toLocaleString()} ر.س
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="font-bold text-muted-foreground">
                      إجمالي الراتب الشهري (Gross)
                    </label>
                    <p className="font-mono font-black text-primary bg-primary/10 p-2.5 rounded-2xl text-sm">
                      {displayTotal.toLocaleString()} ر.س
                    </p>
                  </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">الفئة الوظيفية والكفيل</label>
                <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                  {employee.jobCategory || "غير محدد"}{" "}
                  {employee.sponsorName ? `• الكفيل: ${employee.sponsorName}` : ""}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">طريقة القبض وعمولة البنك</label>
                <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                  {employee.paymentMethod === "cash"
                    ? "نقدي (Cash)"
                    : employee.paymentMethod === "exchange"
                      ? "صرافة"
                      : "تحويل بنكي (WPS)"}{" "}
                  •{" "}
                  {employee.bankCommissionStatus === "deducted"
                    ? "تخصم العمولة"
                    : "لا تخصم العمولة"}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  البنك المعتمد ورقم الحساب
                </label>
                {isEditing && !formData.lockBankData ? (
                  <input
                    type="text"
                    value={formData.bankName || ""}
                    onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-bold"
                  />
                ) : (
                  <p className="font-bold text-foreground bg-muted/20 p-2.5 rounded-2xl">
                    {employee.bankName || "غير مسجل"}{" "}
                    {employee.bankAccountNumber ? `(${employee.bankAccountNumber})` : ""}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-muted-foreground">
                  رقم الآيبان الدولي (IBAN - نظام حماية الأجور)
                </label>
                {isEditing && !formData.lockBankData ? (
                  <input
                    type="text"
                    value={formData.iban || ""}
                    onChange={(e) => setFormData({ ...formData, iban: e.target.value })}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 font-mono font-bold"
                  />
                ) : (
                  <p className="font-mono font-black text-foreground bg-muted/20 p-2.5 rounded-2xl text-xs">
                    {canViewPayroll ? (employee.iban || "غير مسجل") : maskIban(employee.iban)}
                  </p>
                )}
              </div>

              {/* Live Regulations Binding: Bank Commissions + Earnings + Deductions + GOSI 2024–2028 Gradient */}
              <EmployeeFinancialRegulationsPanel
                employee={employee}
                formData={formData}
                setFormData={setFormData}
                isEditing={isEditing}
                canEdit={canEdit}
                setupState={basicDataSetupState}
                onQuickSavePatch={handleQuickSavePatch}
              />
            </div>
              );
            })()}
          </div>
        </TabsContent>
        )}

        {/* Tab 4: Education, Certifications & Skills */}
        <TabsContent value="education" className="space-y-4 pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Academic Qualifications Card */}
            <div
              data-testid="employee-education-card"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 text-primary" />
                  <h4 className="font-black text-xs text-foreground">
                    المؤهلات الأكاديمية والدراسية ({employee.educationRecords?.length || (employee.educationDegree ? 1 : 0)})
                  </h4>
                </div>
                {canEditSelfDetails && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsAddEducationModalOpen(true)}
                    data-testid="add-education-btn"
                    className="h-8 rounded-full text-xs font-bold px-3.5 gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    إضافة مؤهل دراسي
                  </Button>
                )}
              </div>

              {employee.educationRecords && employee.educationRecords.length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {employee.educationRecords.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-2xl border border-border/60 bg-muted/20 p-4 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <span className="font-black text-foreground block text-sm">
                          {rec.degree}
                          {rec.major ? ` — ${rec.major}` : ""}
                        </span>
                        <p className="text-muted-foreground font-semibold">
                          {rec.institution}
                          {rec.country ? ` • ${rec.country}` : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono font-bold text-primary">
                          {rec.graduationYear && <span>سنة التخرج: {rec.graduationYear}</span>}
                          {rec.gradeOrGpa && (
                            <Badge variant="outline" className="text-[10px] rounded-full">
                              التقدير: {rec.gradeOrGpa}
                            </Badge>
                          )}
                        </div>
                        {rec.attachmentName && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenAttachment(rec.attachmentStoragePath, rec.attachmentUrl)
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline pt-1"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            {rec.attachmentName}
                          </button>
                        )}
                      </div>
                      {canEditSelfDetails && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => void handleDeleteEducationRecord(rec.id)}
                          className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                          title="حذف المؤهل"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-muted/20 p-4 rounded-2xl space-y-1.5 text-xs">
                  <span className="font-black text-foreground block text-base">
                    {employee.educationDegree || employee.highestQualification || "غير مسجل"}
                  </span>
                  <p className="text-muted-foreground font-semibold">
                    {employee.university || "لم يتم تسجيل اسم الجامعة بعد"}
                  </p>
                  <span className="text-[10px] text-primary font-mono font-bold block">
                    سنة التخرج: {employee.graduationYear || "غير مسجل"}
                  </span>
                </div>
              )}
            </div>

            {/* Professional Certifications & Languages Card */}
            <div
              data-testid="employee-certifications-card"
              className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div className="flex items-center gap-2">
                  <Award className="h-5 w-5 text-amber-500" />
                  <h4 className="font-black text-xs text-foreground">
                    الشهادات المهنية واللغات المتقنة
                  </h4>
                </div>
                {canEditSelfDetails && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsAddCertModalOpen(true)}
                    data-testid="add-certification-btn"
                    className="h-8 rounded-full text-xs font-bold px-3 gap-1.5 border-amber-400/60 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    إضافة شهادة مهنية
                  </Button>
                )}
              </div>

              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <span className="text-[10px] text-muted-foreground font-bold block">
                    الشهادات المهنية والدورات المعتمدة:
                  </span>
                  {employee.certificationRecords && employee.certificationRecords.length > 0 ? (
                    <div className="space-y-2">
                      {employee.certificationRecords.map((cert) => (
                        <div
                          key={cert.id}
                          className="rounded-2xl border border-border/60 bg-muted/20 p-3 flex items-start justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <span className="font-bold text-foreground block">{cert.title}</span>
                            <span className="text-[11px] text-muted-foreground block">
                              {cert.issuer || "جهة معتمدة"}
                              {cert.credentialId ? ` • رقم: ${cert.credentialId}` : ""}
                            </span>
                            {(cert.issueDate || cert.expiryDate) && (
                              <span className="text-[10px] font-mono text-primary block">
                                {cert.issueDate ? `إصدار: ${cert.issueDate}` : ""}
                                {cert.expiryDate ? ` • انتهاء: ${cert.expiryDate}` : ""}
                              </span>
                            )}
                            {cert.attachmentName && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenAttachment(
                                    cert.attachmentStoragePath,
                                    cert.attachmentUrl,
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline pt-0.5"
                              >
                                <FileText className="h-3 w-3" />
                                {cert.attachmentName}
                              </button>
                            )}
                          </div>
                          {canEditSelfDetails && (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                void handleDeleteCertificationRecord(cert.id, cert.title)
                              }
                              className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                              title="حذف الشهادة"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : employee.certifications && employee.certifications.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {employee.certifications.map((cert, idx) => (
                        <Badge
                          key={idx}
                          variant="secondary"
                          className="text-[11px] rounded-full px-3 py-1 font-bold gap-1.5"
                        >
                          <span>✓ {cert}</span>
                          {canEditSelfDetails && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteCertificationRecord("", cert)}
                              className="hover:text-destructive"
                            >
                              ×
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs font-medium">
                      لا توجد شهادات مهنية مسجلة — اضغط «إضافة شهادة مهنية» لتسجيل شهاداتك
                    </p>
                  )}
                </div>

                <div className="border-t border-border/60 pt-3 space-y-2">
                  <span className="text-[10px] text-muted-foreground font-bold block">
                    اللغات المتقنة:
                  </span>
                  {employee.languages && employee.languages.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {employee.languages.map((lang, idx) => (
                        <Badge
                          key={idx}
                          variant="outline"
                          className="text-[11px] rounded-full px-3 py-1 font-bold border-primary/30 text-primary gap-1.5"
                        >
                          <span>🌐 {lang}</span>
                          {canEditSelfDetails && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveLanguage(lang)}
                              className="hover:text-destructive font-black"
                            >
                              ×
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs font-medium">
                      لا توجد لغات إضافية مسجلة
                    </p>
                  )}
                  {canEditSelfDetails && (
                    <div className="flex gap-2 pt-1">
                      <input
                        type="text"
                        value={newLanguageInput}
                        onChange={(e) => setNewLanguageInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleAddLanguage();
                          }
                        }}
                        placeholder="أضف لغة (مثال: الإنجليزية — متقدم)"
                        className="flex-1 h-9 rounded-xl border border-border/80 bg-muted/40 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleAddLanguage()}
                        className="h-9 rounded-xl text-xs font-bold px-3 gap-1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        إضافة
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 5: Hardware Assets (Linked to «لائحة العهد والوثائق») */}
        <TabsContent value="assets" className="space-y-4 pt-4">
          <div
            data-testid="employee-assets-regulation-card"
            className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <Laptop className="h-5 w-5 text-primary" />
                <div>
                  <h3 className="font-black text-sm text-foreground">
                    العهد والأجهزة المستلمة ({employee.assignedAssets?.length || 0})
                  </h3>
                  <span className="text-[11px] text-muted-foreground font-semibold">
                    مرتبطة بـ «لائحة العهد والوثائق» وإجراءات إخلاء الطرف
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {(() => {
                  const activeCount = (employee.assignedAssets || []).filter(
                    (a) => a.status !== "returned",
                  ).length;
                  return (
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold rounded-full ${
                        activeCount === 0
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                          : "bg-amber-500/10 text-amber-700 border-amber-300"
                      }`}
                    >
                      {activeCount === 0
                        ? "ذمة خالية لإخلاء الطرف ✓"
                        : `${activeCount} عهد نشطة قيد الذمة`}
                    </Badge>
                  );
                })()}
                {canEdit && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsAddAssetModalOpen(true)}
                    data-testid="add-assigned-asset-btn"
                    className="h-8 rounded-full text-xs font-bold px-3.5 gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    تسليم عهدة جديدة
                  </Button>
                )}
              </div>
            </div>

            {employee.assignedAssets && employee.assignedAssets.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                {employee.assignedAssets.map((ast, idx) => {
                  const isReturned = ast.status === "returned";
                  return (
                    <div
                      key={ast.id || idx}
                      className={`rounded-2xl border p-4 flex justify-between items-start gap-3 ${
                        isReturned
                          ? "border-border/50 bg-muted/10 opacity-75"
                          : "border-border/70 bg-muted/20"
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-foreground text-sm">{ast.name}</span>
                          <Badge variant="secondary" className="text-[9px] rounded-full">
                            {ast.type}
                          </Badge>
                        </div>
                        <span className="text-[10px] text-muted-foreground font-mono block">
                          الرقم التسلسلي: {ast.serialNo}
                          {ast.condition ? ` • الحالة: ${ast.condition}` : ""}
                        </span>
                        <span className="text-[10px] text-primary font-mono block">
                          تاريخ التسليم: {ast.assignedDate}
                          {ast.returnedDate ? ` • الإرجاع: ${ast.returnedDate}` : ""}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={`text-[10px] rounded-full ${
                            isReturned
                              ? "bg-muted text-muted-foreground border-border"
                              : "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {isReturned ? "تم الإرجاع والإخلاء ✓" : "مسندة وفي العهدة"}
                        </Badge>
                        {canEdit && (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleToggleAssetReturn(idx)}
                              className="h-7 rounded-full text-[10px] font-bold px-2.5"
                            >
                              {isReturned ? "إعادة تسليم" : "إخلاء / إرجاع"}
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              onClick={() => void handleDeleteAssignedAsset(idx)}
                              className="h-7 w-7 rounded-full text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-center py-8 text-muted-foreground text-xs font-medium">
                لا توجد عهد أو أجهزة مستلمة مسجلة للموظف — اضغط «تسليم عهدة جديدة» للتسجيل من لائحة العهد
              </p>
            )}
          </div>
        </TabsContent>

        {/* Tab 6: Digital Documents Vault */}
        <TabsContent value="documents" className="space-y-4 pt-4">
          <div
            data-testid="employee-documents-vault-card"
            className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-emerald-600" />
                <div>
                  <h3 className="font-black text-sm text-foreground">
                    الخزينة الرقمية والمستندات المعتمدة ({employee.documentsList?.length || 0})
                  </h3>
                  <span className="text-[10px] text-muted-foreground font-semibold">
                    تنبيه انتهاء الوثائق باللائحة: قبل{" "}
                    {basicDataSetupState.general?.docExpiryAlertDays ?? 30} يوماً • الإقامة قبل{" "}
                    {basicDataSetupState.general?.iqamaExpiryAlertDays ?? 60} يوماً
                  </span>
                </div>
              </div>
              {canEditSelfDetails && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsAddVaultDocModalOpen(true)}
                  data-testid="add-vault-document-btn"
                  className="h-8 rounded-full text-xs font-bold px-3.5 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <Upload className="h-3.5 w-3.5" />
                  رفع / إضافة مستند
                </Button>
              )}
            </div>

            {employee.documentsList && employee.documentsList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                {employee.documentsList.map((doc, idx) => (
                  <div
                    key={doc.id || idx}
                    className="rounded-2xl border border-border/60 bg-muted/20 p-4 flex justify-between items-center gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <span className="font-bold text-foreground block text-sm truncate">
                        {doc.title}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono block">
                        رقم المستند: {doc.docNo}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono block">
                        تاريخ الانتهاء: {doc.expiryDate}
                        {doc.fileName ? ` • ${doc.fileName}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant="outline"
                        className={`text-[10px] rounded-full ${
                          doc.status === "valid"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                            : doc.status === "expired"
                              ? "bg-rose-500/10 text-rose-700 border-rose-200"
                              : "bg-amber-500/10 text-amber-700 border-amber-200"
                        }`}
                      >
                        {doc.status === "valid"
                          ? "ساري"
                          : doc.status === "expired"
                            ? "منتهي"
                            : "ينتهي قريباً"}
                      </Badge>
                      {(doc.storagePath || doc.fileUrl || canViewFinancials) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            if (doc.storagePath || doc.fileUrl) {
                              void handleOpenAttachment(doc.storagePath, doc.fileUrl);
                            } else if (canViewFinancials) {
                              setDocModalType("salary_certificate");
                            }
                          }}
                          className="h-8 rounded-full text-xs font-bold gap-1 px-3"
                        >
                          <Eye className="h-3.5 w-3.5 text-primary" />
                          معاينة
                        </Button>
                      )}
                      {canEditSelfDetails && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => void handleDeleteVaultDocument(idx)}
                          className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive"
                          title="حذف المستند"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-center py-8 text-muted-foreground text-xs font-medium">
                لا توجد مستندات أو وثائق معتمدة مسجلة في الخزينة — اضغط «رفع / إضافة مستند» للبدء
              </p>
            )}
          </div>
        </TabsContent>

        {/* Tab 7: Leaves, Attendance, Loans Eligibility, Expense Limits, Approval Chains & Requests Activity */}
        <TabsContent value="activity" className="space-y-4 pt-4">
          {canViewFinancials && (
            <EmployeeLoansExpensesApprovalsPanel
              employee={employee}
              employees={employees}
              loans={loans}
              expenseCategories={expenseCategories}
              approvalChains={approvalChains}
              workLocations={workLocations}
              setupState={basicDataSetupState}
            />
          )}

          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-border/60 pb-3">
              <Clock className="h-5 w-5 text-primary" />
              <h3 className="font-black text-sm text-foreground">
                سجل طلبات الموظف والإجازات والاعتمادات السابقة
              </h3>
            </div>

            {empRequests.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8 font-medium">
                لا توجد طلبات سابقة مسجلة للموظف
              </p>
            ) : (
              <div className="space-y-2.5">
                {empRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl border border-border/60 bg-muted/20 p-4 text-xs flex justify-between items-center"
                  >
                    <div>
                      <span className="font-bold text-foreground block text-sm">
                        {req.payload.leaveTypeNameAr ||
                          req.payload.categoryNameAr ||
                          req.payload.reason}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {req.referenceNo} • {req.submittedAt.split("T")[0]}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] rounded-full px-3 py-1 font-bold ${
                        req.status === "approved"
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                          : req.status === "rejected"
                            ? "bg-destructive/10 text-destructive border-destructive/20"
                            : "bg-amber-500/10 text-amber-700 border-amber-200"
                      }`}
                    >
                      {req.status === "approved"
                        ? "معتمد بالكامل"
                        : req.status === "rejected"
                          ? "مرفوض"
                          : "قيد المراجعة"}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Avatar Changer Modal */}
      <Dialog open={canEdit && isAvatarModalOpen} onOpenChange={setIsAvatarModalOpen}>
        <DialogContent dir="rtl" className="max-w-xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Camera className="h-5 w-5 text-primary" />
              تغيير الصورة الرمزية وصورة الملف الشخصي
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              ارفع صورة من جهازك أو اختر شخصية موشن جرافيك ثابتة ومناسبة لبيئة الموارد البشرية
            </DialogDescription>
          </DialogHeader>

          {hasRoleRepairError && (
            <div className="rounded-2xl border border-rose-300/80 bg-rose-50/90 dark:border-rose-800/60 dark:bg-rose-950/35 p-3 text-xs space-y-2">
              <p className="font-bold text-rose-800 dark:text-rose-200">
                تعذر حفظ الصورة بسبب صلاحية <code className="font-mono">has_role</code> في قاعدة البيانات — انسخ كود الإصلاح وشغّله مرة واحدة في Supabase SQL Editor:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCopyHasRoleRepairSql}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
                >
                  {copiedRepairSql ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedRepairSql ? "تم النسخ ✓" : "نسخ كود SQL"}
                </Button>
                {supabaseSqlEditorUrl && (
                  <a
                    href={supabaseSqlEditorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-card px-2.5 h-8 text-[11px] font-bold text-rose-800 hover:bg-rose-100/60"
                  >
                    <Globe className="h-3 w-3" />
                    فتح SQL Editor
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="space-y-4 py-2">
            {/* Upload from PC */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-foreground block">
                1. رفع صورة من الجهاز:
              </span>
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <Button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-2xl h-11 text-xs font-bold gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                اختيار ورفع ملف صورة (PNG/JPG)
              </Button>
            </div>

            {/* Built-In Static Motion-Graphics HR Character Avatars (Works in BOTH Live & Demo modes, zero external URLs) */}
            <div
              data-testid="cartoon-avatar-gallery"
              className="space-y-3 pt-3 border-t border-border/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">
                  2. أو اختر شخصية موشن جرافيك ثابتة للموظفين:
                </span>
                <div className="inline-flex rounded-full border border-border/70 bg-muted/40 p-0.5 text-[11px] font-bold">
                  {(
                    [
                      { id: "all", label: "الكل (10)" },
                      { id: "male", label: "رجال (5)" },
                      { id: "female", label: "سيدات (5)" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAvatarCategoryFilter(tab.id)}
                      className={`rounded-full px-2.5 py-0.5 transition-all cursor-pointer ${
                        avatarCategoryFilter === tab.id
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {filteredCartoonAvatars.map((avatar) => {
                  const isSelected =
                    (formData.avatarUrl || employee.avatarUrl) === avatar.dataUrl &&
                    !(formData.avatarStoragePath || employee.avatarStoragePath);
                  return (
                    <button
                      key={avatar.id}
                      type="button"
                      disabled={isSaving}
                      data-testid={`cartoon-avatar-${avatar.id}`}
                      onClick={() => handleSelectPresetAvatar(avatar.dataUrl)}
                      title={`${avatar.labelAr} — ${avatar.roleTagAr}`}
                      className={`group flex flex-col items-center gap-1.5 rounded-2xl border p-2 transition-all cursor-pointer ${
                        isSelected
                          ? "border-primary bg-primary/8 ring-2 ring-primary/25"
                          : "border-border/70 bg-muted/20 hover:border-primary/50 hover:bg-muted/40"
                      }`}
                    >
                      <div className="relative h-16 w-16 rounded-full overflow-hidden border-2 border-card shadow-xs group-hover:scale-105 transition-transform">
                        <img
                          src={avatar.dataUrl}
                          alt={avatar.labelAr}
                          className="h-full w-full object-cover"
                        />
                        {isSelected && (
                          <span className="absolute bottom-0 right-0 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-bold text-foreground truncate w-full text-center">
                        {avatar.labelAr}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Direct Image URL (Demo Mode only) */}
            {isStorageInDemoMode() && (
              <div className="space-y-2 pt-2 border-t border-border/60">
                <span className="text-xs font-bold text-foreground block">
                  3. أو أدخل رابط صورة خارجي مباشر (وضع العرض التجريبي فقط):
                </span>
                <div className="flex gap-2">
                  <input
                    type="url"
                    placeholder="https://example.com/photo.jpg"
                    value={customAvatarUrl}
                    onChange={(e) => setCustomAvatarUrl(e.target.value)}
                    className="flex-1 h-9 rounded-2xl border border-border/80 bg-muted/30 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <Button
                    size="sm"
                    onClick={handleSaveCustomAvatarUrl}
                    className="rounded-2xl h-9 text-xs font-bold px-3 cursor-pointer"
                  >
                    تعيين
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Sticky Floating Edit Action Bar when editing */}
      {canEdit && isEditing && (
        <div
          dir="rtl"
          data-testid="employee-profile-sticky-edit-bar"
          className="sticky bottom-4 z-30 mx-auto max-w-3xl rounded-2xl border border-primary/30 bg-card/95 backdrop-blur-md px-5 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-foreground">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
            <span>وضع تعديل ملف الموظف نشط — لا تنسَ حفظ التغييرات</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => setIsEditing(false)}
              className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary px-4 h-9"
            >
              <X className="h-4 w-4" />
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSaving}
              onClick={handleSaveChanges}
              className="rounded-full text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-5 h-9 shadow-xs"
            >
              <Save className="h-4 w-4" />
              {isSaving ? "جاري الحفظ..." : "حفظ التعديلات"}
            </Button>
          </div>
        </div>
      )}

      {/* Lifecycle Status Change Dialog */}
      <Dialog
        open={canManage && canEditLifecycle && isStatusDialogOpen}
        onOpenChange={(open) => {
          if (!isChangingStatus) setIsStatusDialogOpen(open);
        }}
      >
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader className="text-right sm:text-right ps-7 space-y-1.5 border-b border-border/60 pb-4">
            <DialogTitle className="text-base font-black flex items-center gap-2 text-foreground">
              <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
                <RefreshCw className="h-4.5 w-4.5" />
              </span>
              تغيير الحالة الوظيفية للموظف
            </DialogTitle>
            <DialogDescription className="text-xs font-medium text-muted-foreground">
              تحديث الحالة الوظيفية لـ {employee.firstNameAr} {employee.lastNameAr} ({employee.employeeNo}) وتوثيق القرار في سجل دورة الحياة الوظيفية
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-2">
              <label className="block font-bold text-foreground">الحالة الوظيفية الجديدة *</label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      value: "active",
                      label: "نشط على رأس العمل",
                      desc: "عودة للعمل أو تفعيل كامل",
                      tone: "border-emerald-400 bg-emerald-500/10 text-emerald-700",
                    },
                    {
                      value: "on_leave",
                      label: "في إجازة رسمية",
                      desc: "إجازة طويلة أو استثنائية",
                      tone: "border-blue-400 bg-blue-500/10 text-blue-700",
                    },
                    {
                      value: "suspended",
                      label: "موقوف عن العمل",
                      desc: "إيقاف مؤقت أو تحقيق إداري",
                      tone: "border-orange-400 bg-orange-500/10 text-orange-700",
                    },
                    {
                      value: "terminated",
                      label: "منتهية خدمته",
                      desc: "استقالة أو إنهاء علاقة تعاقدية",
                      tone: "border-rose-400 bg-rose-500/10 text-rose-700",
                    },
                  ] as const
                ).map((opt) => {
                  const isSelected = targetStatus === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTargetStatus(opt.value)}
                      className={`rounded-2xl border p-3 text-right transition-all cursor-pointer ${
                        isSelected
                          ? `${opt.tone} shadow-xs ring-1 ring-inset ring-current/30`
                          : "border-border/70 bg-muted/20 text-foreground hover:bg-muted/40"
                      }`}
                    >
                      <span className="block font-black text-xs">{opt.label}</span>
                      <span className="block text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block font-bold text-foreground">تاريخ السريان *</label>
                <input
                  type="date"
                  value={statusEffectiveDate}
                  onChange={(e) => setStatusEffectiveDate(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              {targetStatus === "terminated" && (
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground">نوع إنهاء الخدمة *</label>
                  <select
                    value={statusTerminationType}
                    onChange={(e) => setStatusTerminationType(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border/80 bg-card px-3 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/40"
                  >
                    <option value="resignation">استقالة الموظف (م85)</option>
                    <option value="termination_by_employer">إنهاء من قِبل المنشأة (م84)</option>
                    <option value="contract_expiration">انتهاء مدة العقد (م84)</option>
                    <option value="mutual_agreement">إنهاء بالتراضي (م74)</option>
                    <option value="retirement">التقاعد النظامي</option>
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block font-bold text-foreground">سبب ومبرر التغيير *</label>
              <textarea
                rows={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="اكتب القرار الإداري أو سبب تغيير الحالة الوظيفية..."
                className="w-full rounded-2xl border border-border/80 bg-muted/25 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {targetStatus === "terminated" && (
              <div className="rounded-2xl border border-rose-300/80 bg-rose-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-rose-800 dark:text-rose-200">
                <span className="text-[11px] font-semibold">
                  بعد إنهاء الخدمة، يمكنك الانتقال مباشرة لحساب مكافأة نهاية الخدمة والمخالصة المالية.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setIsStatusDialogOpen(false);
                    navigate({ to: "/payroll" });
                  }}
                  className="rounded-full text-[11px] font-bold h-8 px-3 border-rose-400 text-rose-700 hover:bg-rose-500/20 shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  بدء إجراءات إنهاء الخدمة والتصفية
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="mt-2 gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isChangingStatus}
              onClick={() => setIsStatusDialogOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isChangingStatus || targetStatus === employee.status}
              onClick={handleConfirmStatusChange}
              className={`rounded-full text-xs font-bold px-5 h-9 gap-1.5 ${
                targetStatus === "terminated"
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : "bg-primary hover:bg-primary/90 text-primary-foreground"
              }`}
            >
              {isChangingStatus && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isChangingStatus ? "جاري التحديث..." : "تأكيد تغيير الحالة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: 2-in-1 Add Contract & Smart Auto-Renewal (Linked to Live Leave Regulations & Labor Law) */}
      <Dialog open={isNewContractModalOpen} onOpenChange={setIsNewContractModalOpen}>
        <DialogContent dir="rtl" className="max-w-2xl rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-emerald-600" />
              إضافة عقد / تجديد تلقائي ذكي (2 في 1) — {employee.firstNameAr} {employee.lastNameAr}
            </DialogTitle>
            <DialogDescription className="text-xs">
              يفحص النظام العقود السابقة وسنوات الخدمة المتصلة ويربط الإجازة تلقائياً بلائحة الإجازات ونظام العمل السعودي (المواد 8، 55، 109).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            {/* 2-in-1 Mode Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-muted/40 border border-border/70">
              <button
                type="button"
                data-testid="contract-mode-auto-renewal"
                onClick={() => applySmartRenewalScanToForm("auto_renewal")}
                className={`rounded-xl py-2.5 px-3 font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  contractModalMode === "auto_renewal"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-card/70"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                تجديد تلقائي ذكي (فحص العقود السابقة)
              </button>
              <button
                type="button"
                data-testid="contract-mode-new"
                onClick={() => applySmartRenewalScanToForm("new_contract")}
                className={`rounded-xl py-2.5 px-3 font-black text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  contractModalMode === "new_contract"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-card/70"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة عقد جديد مخصص
              </button>
            </div>

            {/* Smart Historical Contract Scan Panel */}
            {contractModalMode === "auto_renewal" && (
              <div
                data-testid="smart-contract-scan-panel"
                className="rounded-2xl border border-emerald-300/70 bg-emerald-500/5 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-emerald-800 dark:text-emerald-300">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>نتائج الفحص التلقائي للعقود السابقة وسنوات الخدمة</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const rescanned = scanEmployeeContractsForRenewal({ employee, leaveTypes });
                      applySmartRenewalScanToForm("auto_renewal", rescanned);
                      toast.success("تم إعادة فحص العقود السابقة وتحديث التوصيات تلقائياً");
                    }}
                    className="h-7 rounded-full text-[11px] font-bold px-3 gap-1 border-emerald-400/60"
                  >
                    <RefreshCw className="h-3 w-3" />
                    إعادة الفحص والتعبئة
                  </Button>
                </div>

                {/* 4 Scan Summary Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-xl bg-card border border-border/70 p-2.5">
                    <span className="text-[10px] text-muted-foreground font-bold block">العقود المفحوصة</span>
                    <span className="font-mono font-black text-sm text-foreground">
                      {contractRenewalScan.previousContractsCount} عقد
                    </span>
                    <span className="text-[10px] text-muted-foreground block">
                      تجديد #{contractRenewalScan.nextRenewalNumber}
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-border/70 p-2.5">
                    <span className="text-[10px] text-muted-foreground font-bold block">الخدمة المتصلة</span>
                    <span className="font-mono font-black text-sm text-primary">
                      {contractRenewalScan.totalServiceYears} سنة
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground block">
                      منذ {contractRenewalScan.earliestStartDate}
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-border/70 p-2.5">
                    <span className="text-[10px] text-muted-foreground font-bold block">الإجازة السابقة</span>
                    <span className="font-mono font-black text-sm text-foreground">
                      {contractRenewalScan.previousLeaveDays ?? "—"} يوماً
                    </span>
                    <span className="text-[10px] text-muted-foreground block truncate">
                      {contractRenewalScan.previousLeavePolicyName || "غير محدد"}
                    </span>
                  </div>
                  <div className="rounded-xl bg-card border border-emerald-400/70 p-2.5">
                    <span className="text-[10px] text-muted-foreground font-bold block">الاستحقاق الموصى (م109)</span>
                    <span className="font-mono font-black text-sm text-emerald-700 dark:text-emerald-300">
                      {contractRenewalScan.recommendedLeavePolicy.daysPerYear} يوماً
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
                      {contractRenewalScan.leaveUpgradedTo30ByLaw
                        ? "ترقية تلقائية لـ 30 يوماً ★"
                        : contractRenewalScan.preservedAcquiredRight
                          ? "حفظ الحق المكتسب (م8)"
                          : contractRenewalScan.totalServiceYears >= 5
                            ? "5 سنوات فأكثر (م109)"
                            : "أقل من 5 سنوات (م109)"}
                    </span>
                  </div>
                </div>

                {/* Bullet Findings */}
                <ul className="space-y-1 text-[11px] text-foreground/90 font-semibold list-disc pr-4">
                  {contractRenewalScan.scanFindingsAr.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>

                {contractRenewalScan.article55TriggersIndefinite &&
                  newContractForm.contractDurationType !== "indefinite" && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/15 border border-amber-400/60 px-3 py-2 text-[11px]">
                      <span className="font-bold text-amber-900 dark:text-amber-200">
                        توصية المادة (55): يُنصح بتحويل عقد الموظف السعودي إلى «غير محدد المدة».
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          setNewContractForm((prev) => ({
                            ...prev,
                            contractDurationType: "indefinite",
                            endDate: "",
                          }))
                        }
                        className="h-7 rounded-full text-[11px] font-bold bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                      >
                        تطبيق م55
                      </Button>
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">نوع مدة العقد *</label>
                <select
                  value={newContractForm.contractDurationType}
                  onChange={(e) => {
                    const nextDur = e.target.value as NonNullable<Employee["contractDurationType"]>;
                    const nextCatalog = buildContractLeavePolicyCatalog({
                      leaveTypes,
                      contractDurationType: nextDur,
                      totalServiceYears: contractRenewalScan.totalServiceYears,
                    });
                    const chosen =
                      nextCatalog.find((c) => c.id === newContractForm.annualLeavePolicyId) ??
                      nextCatalog[0];
                    setNewContractForm({
                      ...newContractForm,
                      contractDurationType: nextDur,
                      endDate: nextDur === "indefinite" ? "" : newContractForm.endDate,
                      annualLeaveDays: chosen?.daysPerYear ?? (nextDur === "ajeer" ? 0 : 21),
                      annualLeavePolicy: chosen?.shortLabelAr ?? "",
                      annualLeavePolicyId: chosen?.id ?? "",
                      annualLeavePolicyCode: chosen?.code ?? "",
                    });
                  }}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold"
                >
                  <option value="fixed_term">عقد محدد المدة</option>
                  <option value="indefinite">عقد غير محدد المدة</option>
                  <option value="part_time">عمل جزئي</option>
                  <option value="seasonal">عقد موسمي</option>
                  <option value="ajeer">عقد أجير (بدون إجازة سنوية)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">رقم العقد الموحد في قوى (QIWA ID)</label>
                <input
                  type="text"
                  value={newContractForm.qiwaContractNo}
                  onChange={(e) =>
                    setNewContractForm({ ...newContractForm, qiwaContractNo: e.target.value })
                  }
                  placeholder="مثال: QIWA-2027-10482"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تاريخ بداية العقد *</label>
                <input
                  type="date"
                  value={newContractForm.startDate}
                  onChange={(e) =>
                    setNewContractForm({ ...newContractForm, startDate: e.target.value })
                  }
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تاريخ نهاية العقد</label>
                <input
                  type="date"
                  disabled={newContractForm.contractDurationType === "indefinite"}
                  value={
                    newContractForm.contractDurationType === "indefinite"
                      ? ""
                      : newContractForm.endDate
                  }
                  onChange={(e) =>
                    setNewContractForm({ ...newContractForm, endDate: e.target.value })
                  }
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold disabled:opacity-50"
                />
              </div>

              {/* Leave Policy Selector Linked Directly to System Leave Regulations (NO Manual Input) */}
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-bold text-foreground">
                    لائحة الإجازة السنوية (من لائحة الإجازات بالنظام وقانون العمل — م109) *
                  </label>
                  <Badge variant="outline" className="text-[10px] font-bold border-sky-300 text-sky-700 bg-sky-500/10">
                    مرتبط حياً بـ «تهيئة اللوائح ➔ لائحة الإجازات»
                  </Badge>
                </div>
                <select
                  data-testid="contract-modal-leave-policy-select"
                  disabled={newContractForm.contractDurationType === "ajeer"}
                  value={
                    newContractForm.contractDurationType === "ajeer"
                      ? "AJEER_ZERO"
                      : modalLeaveOptions.find(
                          (o) =>
                            (newContractForm.annualLeavePolicyId &&
                              o.id === newContractForm.annualLeavePolicyId) ||
                            o.daysPerYear === newContractForm.annualLeaveDays,
                        )?.id ||
                        modalLeaveOptions[0]?.id ||
                        ""
                  }
                  onChange={(e) => {
                    const chosen = modalLeaveOptions.find((o) => o.id === e.target.value);
                    if (chosen) {
                      setNewContractForm({
                        ...newContractForm,
                        annualLeaveDays: chosen.daysPerYear,
                        annualLeavePolicy: chosen.shortLabelAr,
                        annualLeavePolicyId: chosen.id,
                        annualLeavePolicyCode: chosen.code,
                      });
                    }
                  }}
                  className="w-full h-10 rounded-xl border border-sky-400/60 bg-sky-500/5 px-3 font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                >
                  {modalLeaveOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.labelAr}
                      {opt.isRecommended ? " ★ موصى به وفق مدة الخدمة" : ""}
                    </option>
                  ))}
                </select>
                {supportingStatutoryLeaves.length > 0 &&
                  newContractForm.contractDurationType !== "ajeer" && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-bold text-muted-foreground">
                        الإجازات النظامية المرافقة باللائحة:
                      </span>
                      {supportingStatutoryLeaves.slice(0, 6).map((sl) => (
                        <Badge
                          key={sl.code}
                          variant="secondary"
                          className="text-[10px] rounded-full px-2 py-0.5 font-semibold"
                        >
                          {sl.nameAr} ({sl.days}ي)
                        </Badge>
                      ))}
                    </div>
                  )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-foreground">أيام العمل / ساعات اليوم</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={newContractForm.weeklyWorkDays}
                    onChange={(e) => {
                      const wd = Math.min(6, Math.max(1, Number(e.target.value || 5)));
                      setNewContractForm({
                        ...newContractForm,
                        weeklyWorkDays: wd,
                        weeklyRestDays: Math.max(1, 7 - wd),
                      });
                    }}
                    className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                    title="أيام العمل الأسبوعية"
                  />
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={newContractForm.standardWorkHoursCount}
                    onChange={(e) =>
                      setNewContractForm({
                        ...newContractForm,
                        standardWorkHoursCount: Number(e.target.value || 8),
                      })
                    }
                    className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                    title="ساعات العمل اليومية"
                  />
                </div>
              </div>

              {/* Auto-Renewal Toggle */}
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">سياسة التجديد التلقائي (م55)</label>
                <label className="flex items-center justify-between gap-2 h-10 rounded-xl border border-emerald-300/70 bg-emerald-500/5 px-3 cursor-pointer">
                  <span className="font-bold text-foreground">
                    {newContractForm.autoRenew
                      ? "تجديد تلقائي لمدة مماثلة مفعّل"
                      : "ينتهي بانتهاء مدته (بدون تجديد تلقائي)"}
                  </span>
                  <input
                    data-testid="contract-modal-auto-renew-toggle"
                    type="checkbox"
                    checked={newContractForm.autoRenew}
                    onChange={(e) =>
                      setNewContractForm({ ...newContractForm, autoRenew: e.target.checked })
                    }
                    className="h-4 w-4 accent-emerald-600 rounded"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">بنود العقد الإضافية (قوى)</label>
              <textarea
                rows={2}
                value={newContractForm.clauses}
                onChange={(e) =>
                  setNewContractForm({ ...newContractForm, clauses: e.target.value })
                }
                placeholder="الشروط الإضافية أو التعديلات المعتمدة في العقد..."
                className="w-full rounded-xl border border-border/80 bg-muted/30 p-3 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">ملاحظات العقد</label>
              <input
                type="text"
                value={newContractForm.notes}
                onChange={(e) => setNewContractForm({ ...newContractForm, notes: e.target.value })}
                placeholder="مثال: تجديد سنوي مع ترقية استحقاق الإجازة إلى 30 يوماً"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">إرفاق نسخة العقد الموقع (PDF / صورة)</label>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setNewContractFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-dashed border-primary/50 bg-primary/5 p-2.5 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsNewContractModalOpen(false)}
              className="rounded-full px-4 h-9 text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingNewContract}
              onClick={() => void handleCreateNewContract()}
              data-testid="confirm-save-contract-btn"
              className="rounded-full px-5 h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {isSubmittingNewContract && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {contractModalMode === "auto_renewal"
                ? "اعتماد التجديد التلقائي وأرشفة العقد السابق"
                : "اعتماد وإضافة العقد الجديد"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Add Academic Qualification */}
      <Dialog open={isAddEducationModalOpen} onOpenChange={setIsAddEducationModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-primary" />
              إضافة مؤهل دراسي / أكاديمي
            </DialogTitle>
            <DialogDescription className="text-xs">
              أضف الشهادة الدراسية مع إمكانية إرفاق نسخة رسمية محفوظة في ملف الموظف.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">الدرجة العلمية *</label>
                <select
                  value={eduForm.degree}
                  onChange={(e) => setEduForm({ ...eduForm, degree: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold"
                >
                  <option value="ثانوية عامة">ثانوية عامة</option>
                  <option value="دبلوم">دبلوم</option>
                  <option value="بكالوريوس">بكالوريوس</option>
                  <option value="دبلوم عالي">دبلوم عالي</option>
                  <option value="ماجستير">ماجستير</option>
                  <option value="دكتوراه">دكتوراه</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">التخصص</label>
                <input
                  type="text"
                  value={eduForm.major}
                  onChange={(e) => setEduForm({ ...eduForm, major: e.target.value })}
                  placeholder="مثال: إدارة موارد بشرية / رياضيات"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">الجامعة / المؤسسة التعليمية *</label>
              <input
                type="text"
                value={eduForm.institution}
                onChange={(e) => setEduForm({ ...eduForm, institution: e.target.value })}
                placeholder="مثال: جامعة الملك عبدالعزيز"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">سنة التخرج</label>
                <input
                  type="number"
                  value={eduForm.graduationYear}
                  onChange={(e) => setEduForm({ ...eduForm, graduationYear: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">التقدير / المعدل</label>
                <input
                  type="text"
                  value={eduForm.gradeOrGpa}
                  onChange={(e) => setEduForm({ ...eduForm, gradeOrGpa: e.target.value })}
                  placeholder="ممتاز / 4.75"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">الدولة</label>
                <input
                  type="text"
                  value={eduForm.country}
                  onChange={(e) => setEduForm({ ...eduForm, country: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">مرفق شهادة التخرج (PDF / صورة — اختياري)</label>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setEduFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-dashed border-primary/50 bg-primary/5 p-2.5 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsAddEducationModalOpen(false)}
              className="rounded-full px-4 h-9 text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingEdu}
              onClick={() => void handleAddEducationRecord()}
              className="rounded-full px-5 h-9 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
            >
              {isSubmittingEdu && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              حفظ المؤهل
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Add Professional Certification */}
      <Dialog open={isAddCertModalOpen} onOpenChange={setIsAddCertModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Award className="h-5 w-5 text-amber-500" />
              إضافة شهادة مهنية / دورة تدريبية
            </DialogTitle>
            <DialogDescription className="text-xs">
              توثيق الرخص المهنية والدورات التخصصية مع إرفاق نسخة الشهادة.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold text-foreground">اسم الشهادة أو الدورة *</label>
              <input
                type="text"
                value={certForm.title}
                onChange={(e) => setCertForm({ ...certForm, title: e.target.value })}
                placeholder="مثال: الرخصة المهنية للوظائف التعليمية / SHRM-CP / PMP"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">الجهة المانحة</label>
                <input
                  type="text"
                  value={certForm.issuer}
                  onChange={(e) => setCertForm({ ...certForm, issuer: e.target.value })}
                  placeholder="مثال: هيئة تقويم التعليم والتدريب"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">رقم الاعتماد / الرخصة</label>
                <input
                  type="text"
                  value={certForm.credentialId}
                  onChange={(e) => setCertForm({ ...certForm, credentialId: e.target.value })}
                  placeholder="اختياري"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تاريخ الإصدار</label>
                <input
                  type="date"
                  value={certForm.issueDate}
                  onChange={(e) => setCertForm({ ...certForm, issueDate: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تاريخ الانتهاء (اختياري)</label>
                <input
                  type="date"
                  value={certForm.expiryDate}
                  onChange={(e) => setCertForm({ ...certForm, expiryDate: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">إرفاق نسخة الشهادة (PDF / صورة — اختياري)</label>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-dashed border-amber-400/60 bg-amber-500/5 p-2.5 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsAddCertModalOpen(false)}
              className="rounded-full px-4 h-9 text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingCert}
              onClick={() => void handleAddCertificationRecord()}
              className="rounded-full px-5 h-9 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white gap-1.5"
            >
              {isSubmittingCert && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              حفظ الشهادة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Upload / Add Document to Employee Vault */}
      <Dialog open={isAddVaultDocModalOpen} onOpenChange={setIsAddVaultDocModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Upload className="h-5 w-5 text-emerald-600" />
              رفع / إضافة مستند إلى الخزينة الرقمية
            </DialogTitle>
            <DialogDescription className="text-xs">
              أرفق الشهادات والمستندات الرسمية ليتم حفظها بأمان في سجل الموظف.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold text-foreground">عنوان المستند *</label>
              <input
                type="text"
                value={vaultDocForm.title}
                onChange={(e) => setVaultDocForm({ ...vaultDocForm, title: e.target.value })}
                placeholder="مثال: شهادة البكالوريوس / شهادة الخبرة / صورة جواز السفر"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تصنيف المستند</label>
                <select
                  value={vaultDocForm.category}
                  onChange={(e) => setVaultDocForm({ ...vaultDocForm, category: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold"
                >
                  <option value="qualification">مؤهل دراسي</option>
                  <option value="certification">شهادة مهنية / رخصة</option>
                  <option value="national_id">هوية وطنية / إقامة</option>
                  <option value="passport">جواز سفر</option>
                  <option value="contract">عقد عمل / ملحق</option>
                  <option value="other">مستند آخر</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">رقم المستند</label>
                <input
                  type="text"
                  value={vaultDocForm.docNo}
                  onChange={(e) => setVaultDocForm({ ...vaultDocForm, docNo: e.target.value })}
                  placeholder="اختياري"
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">تاريخ الانتهاء (إن وجد)</label>
              <input
                type="date"
                value={vaultDocForm.expiryDate}
                onChange={(e) => setVaultDocForm({ ...vaultDocForm, expiryDate: e.target.value })}
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">اختيار الملف (PDF / صورة / Word)</label>
              <input
                type="file"
                accept=".pdf,image/*,.doc,.docx"
                onChange={(e) => setVaultDocFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-dashed border-emerald-500/60 bg-emerald-500/5 p-2.5 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsAddVaultDocModalOpen(false)}
              className="rounded-full px-4 h-9 text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingVaultDoc}
              onClick={() => void handleAddVaultDocument()}
              className="rounded-full px-5 h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              {isSubmittingVaultDoc && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              حفظ ورفع المستند
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Assign New Asset from «لائحة العهد والوثائق» */}
      <Dialog open={isAddAssetModalOpen} onOpenChange={setIsAddAssetModalOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Laptop className="h-5 w-5 text-primary" />
              تسليم عهدة جديدة (لائحة العهد والوثائق)
            </DialogTitle>
            <DialogDescription className="text-xs">
              تُسجّل العهدة في ذمة الموظف وتُربط آلياً بإجراءات إخلاء الطرف عند انتهاء الخدمة.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تصنيف العهدة (من اللائحة) *</label>
                <select
                  value={assetForm.type}
                  onChange={(e) => setAssetForm({ ...assetForm, type: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold"
                >
                  {DEFAULT_ASSET_CATEGORIES_AR.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">تاريخ التسليم</label>
                <input
                  type="date"
                  value={assetForm.assignedDate}
                  onChange={(e) => setAssetForm({ ...assetForm, assignedDate: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">اسم / وصف العهدة *</label>
              <input
                type="text"
                value={assetForm.name}
                onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })}
                placeholder="مثال: Dell Latitude 5540 / شريحة جوال عمل"
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">الرقم التسلسلي / كود الأصل</label>
                <input
                  type="text"
                  value={assetForm.serialNo}
                  onChange={(e) => setAssetForm({ ...assetForm, serialNo: e.target.value })}
                  placeholder="SN-2026-..."
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-mono font-bold"
                />
              </div>
              <div className="space-y-1.5">
                <label className="font-bold text-foreground">الحالة عند التسليم</label>
                <select
                  value={assetForm.condition}
                  onChange={(e) => setAssetForm({ ...assetForm, condition: e.target.value })}
                  className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 font-bold"
                >
                  <option value="جديد / ممتاز">جديد / ممتاز</option>
                  <option value="مستخدم بحالة جيدة">مستخدم بحالة جيدة</option>
                  <option value="يحتاج صيانة دورية">يحتاج صيانة دورية</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-foreground">ملاحظات (اختياري)</label>
              <input
                type="text"
                value={assetForm.notes}
                onChange={(e) => setAssetForm({ ...assetForm, notes: e.target.value })}
                placeholder="ملحقات، شاحن، حقيبة..."
                className="w-full h-10 rounded-xl border border-border/80 bg-muted/30 px-3 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border/60 pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsAddAssetModalOpen(false)}
              className="rounded-full px-4 h-9 text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmittingAsset}
              onClick={() => void handleAddAssignedAsset()}
              className="rounded-full px-5 h-9 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
            >
              {isSubmittingAsset && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              اعتماد وتسليم العهدة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Official PDF Document Modal */}
      {docModalType && employee && (
        <OfficialDocumentModal
          isOpen={!!docModalType}
          onClose={() => setDocModalType(null)}
          employee={employee}
          documentType={docModalType}
        />
      )}
    </div>
  );
};
