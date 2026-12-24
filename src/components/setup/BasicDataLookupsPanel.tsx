import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  FileText,
  Flag,
  Folder,
  Globe,
  GraduationCap,
  Heart,
  HeartPulse,
  IdCard,
  Landmark,
  Layers,
  List,
  Menu,
  Pencil,
  PieChart,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Signpost,
  Star,
  Tag,
  Trash2,
  Trophy,
  Users,
  UserSquare2,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import type { LeaveTypePolicy } from "../../types";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { buildPrintTitle, renderPrintDocument } from "../../lib/utils/print-window";
import {
  BASIC_LOOKUP_MENU_ITEMS,
  BASIC_LOOKUP_TOP_TABS,
  DOCUMENT_BAND_TYPE_OPTIONS,
  formatIdValidationRuleAr,
  ID_RULE_CHAR_TYPE_LABELS_AR,
  INQUIRY_PENALTY_OPTIONS,
  INSURANCE_GENDER_OPTIONS,
  INSURANCE_KINSHIP_OPTIONS,
  JOB_LEVEL_TYPE_OPTIONS,
  testIdNumberAgainstRule,
  type BasicDataLookupsState,
  type BasicLookupItem,
  type BasicLookupKey,
  type BasicLookupTopTabId,
  type IdRuleCharType,
} from "../../lib/domains/setup/basic-data-setup-store";

interface BasicDataLookupsPanelProps {
  value: BasicDataLookupsState;
  leaveTypes: LeaveTypePolicy[];
  companyNameAr?: string;
  canManage: boolean;
  onChange: (next: BasicDataLookupsState) => void;
}

const LOOKUP_ICONS: Record<BasicLookupKey, React.ComponentType<{ className?: string }>> = {
  tracks: Signpost,
  mainDepartments: Layers,
  departments: Folder,
  jobLevels: List,
  jobCategories: Briefcase,
  specialties: IdCard,
  sectors: PieChart,
  currentJobs: Settings,
  jobTitles: UserSquare2,
  inquiryCategories: Tag,
  maritalStatuses: Heart,
  nationalities: Flag,
  religions: Database,
  countries: Globe,
  banks: Landmark,
  idTypes: IdCard,
  contractTypes: FileText,
  universities: GraduationCap,
  qualifications: Award,
  contractClauses: List,
  documentTypes: Folder,
  evaluationCriteria: Star,
  grades: Trophy,
  trainingTypes: BookOpen,
  insuranceCompanies: HeartPulse,
  insuranceClasses: Layers,
  insuranceAgeBrackets: Users,
};

const LOOKUP_PRINT_CSS = `
@page { size: A4 portrait; margin: 14mm; }
body { font-family: "Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, sans-serif; font-variant-numeric: tabular-nums; color: #0f172a; direction: rtl; margin: 0; padding: 16px; }
h1 { font-family: "Inter", "Readex Pro", sans-serif; font-size: 18px; margin: 0 0 6px; color: #0066ff; }
p.sub { font-size: 11px; color: #64748b; margin: 0 0 14px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th { background: #f1f5f9; color: #0f172a; padding: 8px 10px; text-align: right; border: 1px solid #cbd5e1; font-weight: 700; }
td { padding: 7px 10px; border: 1px solid #e2e8f0; text-align: right; }
tr:nth-child(even) td { background: #f8fafc; }
`;

export const BasicDataLookupsPanel: React.FC<BasicDataLookupsPanelProps> = ({
  value,
  leaveTypes,
  companyNameAr,
  canManage,
  onChange,
}) => {
  const [activeTopTab, setActiveTopTab] = useState<BasicLookupTopTabId>("work_data");
  const [activeKey, setActiveKey] = useState<BasicLookupKey>("tracks");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Common Form states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");

  // Work Data extras (Job Levels & Job Categories)
  const [levelType, setLevelType] = useState<string>("افتراضي");
  const [linkedLeaves, setLinkedLeaves] = useState<string[]>([]);
  const [leavePickerOpen, setLeavePickerOpen] = useState(false);

  // Inquiry Categories extras (التصنيف المسائلات)
  const [penaltyName, setPenaltyName] = useState<string>("");
  const [isActive, setIsActive] = useState<boolean>(true);

  // Bank extras (بنك)
  const [bankCode, setBankCode] = useState<string>("");
  const [sabbBankCode, setSabbBankCode] = useState<string>("");
  const [isPayrollDisbursementBank, setIsPayrollDisbursementBank] = useState<boolean>(false);

  // ID Type extras (نوع الهوية)
  const [idCode, setIdCode] = useState<string>("");
  const [idRuleCharType, setIdRuleCharType] = useState<IdRuleCharType>("digits_only");
  const [idRuleStartsWith, setIdRuleStartsWith] = useState<string>("");
  const [idRuleMinLength, setIdRuleMinLength] = useState<string>("");
  const [idRuleMaxLength, setIdRuleMaxLength] = useState<string>("");
  const [displayOrder, setDisplayOrder] = useState<number>(0);
  const [acceptedInBanks, setAcceptedInBanks] = useState<boolean>(false);
  const [idTestSample, setIdTestSample] = useState<string>("");

  // Contracts, Clauses, Documents & Evaluation extras (Tab 3)
  const [isAjeer, setIsAjeer] = useState<boolean>(false);
  const [details, setDetails] = useState<string>("");
  const [docBandType, setDocBandType] = useState<string>("");
  const [docOrderNumber, setDocOrderNumber] = useState<number>(0);
  const [alertDaysBefore, setAlertDaysBefore] = useState<number>(90);
  const [jobName, setJobName] = useState<string>("");
  const [scoreWeight, setScoreWeight] = useState<string>("");

  // Insurance Companies, Classes & Age Brackets extras (Tab 4)
  const [policyDocumentNumber, setPolicyDocumentNumber] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [insuranceCompanyName, setInsuranceCompanyName] = useState<string>("");
  const [insuranceClassName, setInsuranceClassName] = useState<string>("");
  const [ageFrom, setAgeFrom] = useState<number>(0);
  const [ageTo, setAgeTo] = useState<number>(0);
  const [gender, setGender] = useState<string>("");
  const [kinshipRelation, setKinshipRelation] = useState<string>("");
  const [insuranceAmount, setInsuranceAmount] = useState<number>(0);
  const [isMarried, setIsMarried] = useState<boolean>(false);
  const [isEmployee, setIsEmployee] = useState<boolean>(false);

  // Table search, column filters & pagination
  const [globalSearch, setGlobalSearch] = useState("");
  const [filterAr, setFilterAr] = useState("");
  const [filterEn, setFilterEn] = useState("");
  const [filterExtra, setFilterExtra] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  const visibleMenuItems = useMemo(
    () => BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === activeTopTab),
    [activeTopTab],
  );

  const activeMeta = useMemo(
    () =>
      BASIC_LOOKUP_MENU_ITEMS.find((m) => m.key === activeKey) ??
      visibleMenuItems[0] ??
      BASIC_LOOKUP_MENU_ITEMS[0],
    [activeKey, visibleMenuItems],
  );

  const availableLeaveOptions = useMemo(() => {
    const live = leaveTypes
      .map((lt) => lt.nameAr?.trim())
      .filter((n): n is string => Boolean(n));
    if (live.length > 0) return Array.from(new Set(live));
    return [
      "إجازة سنوية 30 يوم",
      "إجازة بدون راتب",
      "إجازة مرضية",
      "إجازة زواج",
      "إجازة وفاة",
      "إجازة أمومة / وضع",
    ];
  }, [leaveTypes]);

  const availableJobOptions = useMemo(() => {
    const names = [
      ...(value.currentJobs ?? []).map((j) => j.nameAr),
      ...(value.jobTitles ?? []).map((j) => j.nameAr),
    ].filter(Boolean);
    return Array.from(new Set(names));
  }, [value.currentJobs, value.jobTitles]);

  const availableInsuranceCompanies = useMemo(
    () => (value.insuranceCompanies ?? []).map((c) => c.nameAr).filter(Boolean),
    [value.insuranceCompanies],
  );

  const availableInsuranceClasses = useMemo(() => {
    const all = value.insuranceClasses ?? [];
    if (!insuranceCompanyName) return all.map((c) => c.nameAr).filter(Boolean);
    const filtered = all.filter(
      (c) => !c.insuranceCompanyName || c.insuranceCompanyName === insuranceCompanyName,
    );
    return (filtered.length > 0 ? filtered : all).map((c) => c.nameAr).filter(Boolean);
  }, [value.insuranceClasses, insuranceCompanyName]);

  const liveIdRuleObj = useMemo(
    () => ({
      idRuleCharType,
      idRuleStartsWith,
      idRuleMinLength: idRuleMinLength ? Number(idRuleMinLength) : undefined,
      idRuleMaxLength: idRuleMaxLength ? Number(idRuleMaxLength) : undefined,
    }),
    [idRuleCharType, idRuleStartsWith, idRuleMinLength, idRuleMaxLength],
  );

  const liveIdRuleSummary = useMemo(
    () => formatIdValidationRuleAr(liveIdRuleObj),
    [liveIdRuleObj],
  );

  const liveIdTestResult = useMemo(() => {
    if (!idTestSample.trim()) return null;
    return testIdNumberAgainstRule(idTestSample, liveIdRuleObj);
  }, [idTestSample, liveIdRuleObj]);

  const resetForm = () => {
    setEditingId(null);
    setNameAr("");
    setNameEn("");
    setLevelType("افتراضي");
    setLinkedLeaves([]);
    setLeavePickerOpen(false);
    setPenaltyName("");
    setIsActive(true);
    setBankCode("");
    setSabbBankCode("");
    setIsPayrollDisbursementBank(false);
    setIdCode("");
    setIdRuleCharType("digits_only");
    setIdRuleStartsWith("");
    setIdRuleMinLength("");
    setIdRuleMaxLength("");
    setDisplayOrder(0);
    setAcceptedInBanks(false);
    setIdTestSample("");
    setIsAjeer(false);
    setDetails("");
    setDocBandType("");
    setDocOrderNumber(0);
    setAlertDaysBefore(90);
    setJobName("");
    setScoreWeight("");
    setPolicyDocumentNumber("");
    setStartDate("");
    setEndDate("");
    setInsuranceCompanyName("");
    setInsuranceClassName("");
    setAgeFrom(0);
    setAgeTo(0);
    setGender("");
    setKinshipRelation("");
    setInsuranceAmount(0);
    setIsMarried(false);
    setIsEmployee(false);
  };

  const resetFilters = () => {
    setGlobalSearch("");
    setFilterAr("");
    setFilterEn("");
    setFilterExtra("");
    setPage(1);
  };

  const handleSelectTopTab = (tabId: BasicLookupTopTabId) => {
    setActiveTopTab(tabId);
    const first = BASIC_LOOKUP_MENU_ITEMS.find((m) => m.topTab === tabId);
    if (first) setActiveKey(first.key);
    resetForm();
    resetFilters();
  };

  const handleSelectKey = (key: BasicLookupKey) => {
    setActiveKey(key);
    resetForm();
    resetFilters();
  };

  const items = value[activeMeta.key] ?? [];

  const filteredItems = useMemo(() => {
    const g = globalSearch.trim().toLowerCase();
    const fAr = filterAr.trim().toLowerCase();
    const fEn = filterEn.trim().toLowerCase();
    const fEx = filterExtra.trim().toLowerCase();

    return items.filter((item) => {
      const arStr = (item.nameAr || "").toLowerCase();
      const enStr = (item.nameEn || "").toLowerCase();
      const extraStr = [
        item.levelType,
        (item.linkedLeaves || []).join(" "),
        item.penaltyName,
        item.bankCode,
        item.sabbBankCode,
        item.idCode,
        item.details,
        item.docBandType,
        item.jobName,
        item.scoreWeight !== undefined ? String(item.scoreWeight) : "",
        item.policyDocumentNumber,
        item.startDate,
        item.endDate,
        item.insuranceCompanyName,
        item.insuranceClassName,
        item.gender,
        item.kinshipRelation,
        activeMeta.hasIdRuleFields ? formatIdValidationRuleAr(item) : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      if (fAr && !arStr.includes(fAr)) return false;
      if (fEn && !enStr.includes(fEn)) return false;
      if (fEx && !extraStr.includes(fEx)) return false;
      if (g && !`${arStr} ${enStr} ${extraStr}`.includes(g)) return false;
      return true;
    });
  }, [items, globalSearch, filterAr, filterEn, filterExtra, activeMeta.hasIdRuleFields]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);

  const handleSaveItem = () => {
    if (!canManage) {
      toast.error("ليس لديك صلاحية التعديل على البيانات الأساسية");
      return;
    }
    const cleanAr = nameAr.trim();
    if (!cleanAr) {
      toast.error(`يرجى إدخال الاسم بالعربية (${activeMeta.titleAr})`);
      return;
    }

    const nextRow: BasicLookupItem = {
      id: editingId ?? `${activeMeta.key}_${Date.now()}`,
      nameAr: cleanAr,
      nameEn: nameEn.trim() || undefined,
      ...(activeMeta.hasLevelType ? { levelType: levelType || "افتراضي" } : {}),
      ...(activeMeta.hasLinkedLeaves ? { linkedLeaves: [...linkedLeaves] } : {}),
      ...(activeMeta.hasPenaltyAndActive
        ? { penaltyName: penaltyName.trim() || cleanAr, isActive }
        : {}),
      ...(activeMeta.hasBankFields
        ? {
            bankCode: bankCode.trim().toUpperCase(),
            sabbBankCode: sabbBankCode.trim().toUpperCase(),
            isPayrollDisbursementBank,
          }
        : {}),
      ...(activeMeta.hasIdRuleFields
        ? {
            idCode:
              idCode.trim().toUpperCase() ||
              cleanAr.replace(/\s+/g, "_").toUpperCase().slice(0, 20),
            idRuleCharType,
            idRuleStartsWith: idRuleStartsWith.trim(),
            idRuleMinLength: idRuleMinLength ? Number(idRuleMinLength) : undefined,
            idRuleMaxLength: idRuleMaxLength ? Number(idRuleMaxLength) : undefined,
            displayOrder: Number(displayOrder) || 0,
            acceptedInBanks,
            isActive,
          }
        : {}),
      ...(activeMeta.hasAjeerFlag ? { isAjeer } : {}),
      ...(activeMeta.hasDetailsAndActive ? { details: details.trim(), isActive } : {}),
      ...(activeMeta.hasDocumentBandFields
        ? {
            docBandType: docBandType || "أخرى",
            docOrderNumber: Number(docOrderNumber) || 0,
            alertDaysBefore: Number(alertDaysBefore) || 0,
          }
        : {}),
      ...(activeMeta.hasEvaluationFields
        ? {
            jobName: jobName || "",
            scoreWeight: scoreWeight ? Number(scoreWeight) : 0,
          }
        : {}),
      ...(activeMeta.hasInsuranceCompanyFields
        ? {
            policyDocumentNumber: policyDocumentNumber.trim(),
            startDate,
            endDate,
          }
        : {}),
      ...(activeMeta.hasInsuranceClassFields
        ? {
            insuranceCompanyName,
          }
        : {}),
      ...(activeMeta.hasInsuranceAgeBracketFields
        ? {
            ageFrom: Number(ageFrom) || 0,
            ageTo: Number(ageTo) || 0,
            insuranceCompanyName,
            insuranceClassName,
            gender: gender || "الكل",
            kinshipRelation: kinshipRelation || "الكل",
            insuranceAmount: Number(insuranceAmount) || 0,
            isMarried,
            isEmployee,
          }
        : {}),
    };

    const nextList = editingId
      ? items.map((row) => (row.id === editingId ? nextRow : row))
      : [nextRow, ...items];

    onChange({
      ...value,
      [activeMeta.key]: nextList,
    });
    toast.success(
      editingId
        ? `تم تحديث «${cleanAr}» بنجاح`
        : `تمت إضافة «${cleanAr}» إلى ${activeMeta.titleAr} بنجاح`,
    );
    resetForm();
  };

  const handleStartEdit = (row: BasicLookupItem) => {
    setEditingId(row.id);
    setNameAr(row.nameAr);
    setNameEn(row.nameEn ?? "");
    setLevelType(row.levelType ?? "افتراضي");
    setLinkedLeaves(row.linkedLeaves ?? []);
    setPenaltyName(row.penaltyName ?? "");
    setIsActive(row.isActive ?? true);
    setBankCode(row.bankCode ?? "");
    setSabbBankCode(row.sabbBankCode ?? "");
    setIsPayrollDisbursementBank(Boolean(row.isPayrollDisbursementBank));
    setIdCode(row.idCode ?? "");
    setIdRuleCharType(row.idRuleCharType ?? "digits_only");
    setIdRuleStartsWith(row.idRuleStartsWith ?? "");
    setIdRuleMinLength(row.idRuleMinLength ? String(row.idRuleMinLength) : "");
    setIdRuleMaxLength(row.idRuleMaxLength ? String(row.idRuleMaxLength) : "");
    setDisplayOrder(row.displayOrder ?? 0);
    setAcceptedInBanks(Boolean(row.acceptedInBanks));
    setIdTestSample("");
    setIsAjeer(Boolean(row.isAjeer));
    setDetails(row.details ?? "");
    setDocBandType(row.docBandType ?? "");
    setDocOrderNumber(row.docOrderNumber ?? 0);
    setAlertDaysBefore(row.alertDaysBefore ?? 90);
    setJobName(row.jobName ?? "");
    setScoreWeight(row.scoreWeight !== undefined ? String(row.scoreWeight) : "");
    setPolicyDocumentNumber(row.policyDocumentNumber ?? "");
    setStartDate(row.startDate ?? "");
    setEndDate(row.endDate ?? "");
    setInsuranceCompanyName(row.insuranceCompanyName ?? "");
    setInsuranceClassName(row.insuranceClassName ?? "");
    setAgeFrom(row.ageFrom ?? 0);
    setAgeTo(row.ageTo ?? 0);
    setGender(row.gender ?? "");
    setKinshipRelation(row.kinshipRelation ?? "");
    setInsuranceAmount(row.insuranceAmount ?? 0);
    setIsMarried(Boolean(row.isMarried));
    setIsEmployee(Boolean(row.isEmployee));
    setLeavePickerOpen(false);
  };

  const handleToggleRowActive = (id: string) => {
    if (!canManage) return;
    const nextList = items.map((row) =>
      row.id === id ? { ...row, isActive: !(row.isActive ?? true) } : row,
    );
    onChange({ ...value, [activeMeta.key]: nextList });
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    const nextList = items.filter((row) => row.id !== id);
    onChange({
      ...value,
      [activeMeta.key]: nextList,
    });
    if (editingId === id) resetForm();
    toast.success("تم حذف العنصر بنجاح");
  };

  const toggleLinkedLeave = (leaveName: string) => {
    setLinkedLeaves((prev) =>
      prev.includes(leaveName) ? prev.filter((l) => l !== leaveName) : [...prev, leaveName],
    );
  };

  const buildExportColumnsAndRows = () => {
    const headers: string[] = ["الاسم بالعربية", "الاسم بالإنجليزية"];
    if (activeMeta.hasLevelType) headers.push("النوع");
    if (activeMeta.hasLinkedLeaves) headers.push("الإجازات المرتبطة");
    if (activeMeta.hasPenaltyAndActive) headers.push("الجزاء", "الحالة");
    if (activeMeta.hasBankFields) {
      headers.push("رمز البنك", "رمز البنك الخاص بـ SABB", "بنك صرف الرواتب");
    }
    if (activeMeta.hasIdRuleFields) {
      headers.push("الكود", "قاعدة التحقق", "مقبول في البنوك", "مفعّل");
    }
    if (activeMeta.hasAjeerFlag) headers.push("أجير");
    if (activeMeta.hasDetailsAndActive) headers.push("تفاصيل", "تفعيل");
    if (activeMeta.hasDocumentBandFields) {
      headers.push("رقم المستند", "عدد أيام التنبيه", "نوع البند");
    }
    if (activeMeta.hasEvaluationFields) headers.push("درجة", "الوظيفة");
    if (activeMeta.hasInsuranceCompanyFields) {
      headers.push("رقم المستند", "تاريخ البداية", "تاريخ النهاية");
    }
    if (activeMeta.hasInsuranceClassFields) headers.push("شركة التأمين");
    if (activeMeta.hasInsuranceAgeBracketFields) {
      headers.push(
        "العمر من",
        "العمر إلى",
        "فئة التأمين",
        "شركة التأمين",
        "الجنس",
        "صلة القرابة",
        "مبلغ التأمين",
        "موظف",
        "متزوج",
      );
    }

    const rows = filteredItems.map((r) => {
      const cells: string[] = [r.nameAr, r.nameEn ?? ""];
      if (activeMeta.hasLevelType) cells.push(r.levelType ?? "");
      if (activeMeta.hasLinkedLeaves) cells.push((r.linkedLeaves ?? []).join("، "));
      if (activeMeta.hasPenaltyAndActive) {
        cells.push(r.penaltyName ?? "", (r.isActive ?? true) ? "مفعّل" : "موقوف");
      }
      if (activeMeta.hasBankFields) {
        cells.push(
          r.bankCode ?? "",
          r.sabbBankCode ?? "",
          r.isPayrollDisbursementBank ? "نعم" : "لا",
        );
      }
      if (activeMeta.hasIdRuleFields) {
        cells.push(
          r.idCode ?? "",
          formatIdValidationRuleAr(r),
          r.acceptedInBanks ? "نعم" : "لا",
          (r.isActive ?? true) ? "مفعّل" : "موقوف",
        );
      }
      if (activeMeta.hasAjeerFlag) cells.push(r.isAjeer ? "نعم" : "لا");
      if (activeMeta.hasDetailsAndActive) {
        cells.push(r.details ?? "", (r.isActive ?? true) ? "مفعّل" : "موقوف");
      }
      if (activeMeta.hasDocumentBandFields) {
        cells.push(
          String(r.docOrderNumber ?? 0),
          String(r.alertDaysBefore ?? 0),
          r.docBandType ?? "",
        );
      }
      if (activeMeta.hasEvaluationFields) {
        cells.push(String(r.scoreWeight ?? 0), r.jobName ?? "");
      }
      if (activeMeta.hasInsuranceCompanyFields) {
        cells.push(r.policyDocumentNumber ?? "", r.startDate ?? "", r.endDate ?? "");
      }
      if (activeMeta.hasInsuranceClassFields) {
        cells.push(r.insuranceCompanyName ?? "");
      }
      if (activeMeta.hasInsuranceAgeBracketFields) {
        cells.push(
          String(r.ageFrom ?? 0),
          String(r.ageTo ?? 0),
          r.insuranceClassName ?? "",
          r.insuranceCompanyName ?? "",
          r.gender ?? "",
          r.kinshipRelation ?? "",
          String(r.insuranceAmount ?? 0),
          r.isEmployee ? "نعم" : "لا",
          r.isMarried ? "نعم" : "لا",
        );
      }
      return cells;
    });

    return { headers, rows };
  };

  const handleExportCsv = () => {
    const { headers, rows } = buildExportColumnsAndRows();
    const escapeCell = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv =
      "\uFEFF" +
      [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
        "\n",
      );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `basic-data-${activeMeta.key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`تم تصدير جدول ${activeMeta.titleAr} إلى Excel/CSV`);
  };

  const handlePrintPdf = () => {
    const printWin = window.open("", "_blank", "width=960,height=1050");
    if (!printWin) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة");
      return;
    }
    const { headers, rows } = buildExportColumnsAndRows();
    const container = document.createElement("div");
    const h1 = document.createElement("h1");
    h1.textContent = `${activeMeta.titleAr} — ${companyNameAr || "Focus HRMS"}`;
    const sub = document.createElement("p");
    sub.className = "sub";
    sub.textContent = `إجمالي السجلات: ${rows.length} • تاريخ الطباعة: ${new Date().toLocaleDateString("ar-SA")}`;
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    for (const col of headers) {
      const th = document.createElement("th");
      th.textContent = col;
      trHead.appendChild(th);
    }
    thead.appendChild(trHead);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of rows) {
      const tr = document.createElement("tr");
      for (const val of r) {
        const td = document.createElement("td");
        td.textContent = val;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(h1);
    container.appendChild(sub);
    container.appendChild(table);

    renderPrintDocument(printWin.document, {
      title: buildPrintTitle("تهيئة البيانات الأساسية", activeMeta.titleAr),
      css: LOOKUP_PRINT_CSS,
      body: container,
    });
    printWin.focus();
    window.setTimeout(() => printWin.print(), 250);
  };

  const ActiveIcon = LOOKUP_ICONS[activeMeta.key];
  const topTabTitle =
    BASIC_LOOKUP_TOP_TABS.find((t) => t.id === activeTopTab)?.titleAr ?? "اعدادات بيانات العمل";

  const extraColumnsCount =
    (activeMeta.hasLevelType ? 1 : 0) +
    (activeMeta.hasLinkedLeaves ? 1 : 0) +
    (activeMeta.hasPenaltyAndActive ? 2 : 0) +
    (activeMeta.hasBankFields ? 3 : 0) +
    (activeMeta.hasIdRuleFields ? 4 : 0) +
    (activeMeta.hasAjeerFlag ? 1 : 0) +
    (activeMeta.hasDetailsAndActive ? 2 : 0) +
    (activeMeta.hasDocumentBandFields ? 3 : 0) +
    (activeMeta.hasEvaluationFields ? 2 : 0) +
    (activeMeta.hasInsuranceCompanyFields ? 3 : 0) +
    (activeMeta.hasInsuranceClassFields ? 1 : 0) +
    (activeMeta.hasInsuranceAgeBracketFields ? 9 : 0);

  return (
    <div data-testid="basic-data-lookups-panel" className="space-y-4" dir="rtl">
      {/* Focus HRMS Material 3 Pill Tabs Strip */}
      <div data-testid="basic-lookups-top-tabs" className="classera-tabs-strip">
        {BASIC_LOOKUP_TOP_TABS.map((tab) => {
          const isActive = activeTopTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`lookup-top-tab-${tab.id}`}
              onClick={() => handleSelectTopTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-card/70"
              }`}
            >
              {tab.titleAr}
            </button>
          );
        })}
      </div>

      {/* Main Split: Right-Hand Collapsible Menu + Left-Hand Focus HRMS Form & DataGrid */}
      <div
        className={`grid grid-cols-1 gap-4 items-start ${
          sidebarCollapsed
            ? "lg:grid-cols-[64px_minmax(0,1fr)]"
            : "lg:grid-cols-[230px_minmax(0,1fr)]"
        }`}
      >
        {/* Right-Hand Vertical Menu */}
        <aside
          data-testid="basic-lookups-side-menu"
          className="rounded-2xl border border-border/80 bg-card p-2.5 shadow-2xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 border-b border-border/60">
            {!sidebarCollapsed && (
              <span className="text-xs font-black text-foreground truncate">{topTabTitle}</span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? "توسيع القائمة" : "طي القائمة"}
              className="h-7 w-7 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1 pt-0.5">
            {visibleMenuItems.map((menu) => {
              const Icon = LOOKUP_ICONS[menu.key];
              const isActive = activeMeta.key === menu.key;
              return (
                <button
                  key={menu.key}
                  type="button"
                  data-testid={`lookup-menu-${menu.key}`}
                  title={menu.titleAr}
                  onClick={() => handleSelectKey(menu.key)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer text-start ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
                  } ${sidebarCollapsed ? "justify-center px-0" : ""}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? "text-primary-foreground" : "text-primary"
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{menu.titleAr}</span>}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Left-Hand Content Canvas */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs space-y-4 min-w-0">
          {/* Focus HRMS M3 Input Card */}
          <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <ActiveIcon className="h-4 w-4 text-primary" />
                <span>{activeMeta.titleAr}</span>
                {editingId && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-300">
                    وضع التعديل
                  </span>
                )}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  إلغاء التعديل
                </button>
              )}
            </div>

            {/* ======== SPECIALIZED FORM: نوع الهوية (ID Types + Validation Rule Builder) ======== */}
            {activeMeta.hasIdRuleFields ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="مثال: هوية وطنية / إقامة"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="National ID / Iqama"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الكود</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={idCode}
                      onChange={(e) => setIdCode(e.target.value)}
                      placeholder="NATIONAL_ID"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                </div>

                {/* قاعدة التحقق (Validation Rule Builder Card) */}
                <div className="rounded-2xl border border-primary/20 bg-card p-4 space-y-3.5">
                  <div className="flex items-center gap-2 font-black text-primary">
                    <ShieldCheck className="h-4 w-4" />
                    <span>قاعدة التحقق</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block font-bold text-foreground/85">الرقم يتكون من</label>
                      <select
                        disabled={!canManage}
                        value={idRuleCharType}
                        onChange={(e) => setIdRuleCharType(e.target.value as IdRuleCharType)}
                        className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                      >
                        {(Object.keys(ID_RULE_CHAR_TYPE_LABELS_AR) as IdRuleCharType[]).map((k) => (
                          <option key={k} value={k}>
                            {ID_RULE_CHAR_TYPE_LABELS_AR[k]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block font-bold text-foreground/85">
                        يبدأ بـ (اختياري)
                      </label>
                      <input
                        type="text"
                        disabled={!canManage}
                        value={idRuleStartsWith}
                        onChange={(e) => setIdRuleStartsWith(e.target.value)}
                        placeholder="مثال: 1 أو 2,3 — افصل بفاصلة"
                        className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block font-bold text-foreground/85">
                        عدد الخانات — من
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        disabled={!canManage}
                        value={idRuleMinLength}
                        onChange={(e) => setIdRuleMinLength(e.target.value)}
                        placeholder="10"
                        className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block font-bold text-foreground/85">
                        عدد الخانات — إلى
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        disabled={!canManage}
                        value={idRuleMaxLength}
                        onChange={(e) => setIdRuleMaxLength(e.target.value)}
                        placeholder="10"
                        className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block font-bold text-foreground/85">الترتيب</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canManage}
                        value={displayOrder}
                        onChange={(e) => setDisplayOrder(Number(e.target.value) || 0)}
                        className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                      />
                    </div>
                  </div>

                  {/* Live Rule Summary + Interactive Tester (جرّب رقم) */}
                  <div className="rounded-xl border border-dashed border-border bg-muted/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-foreground">
                        ملخص القاعدة:{" "}
                        <span className="text-primary">{liveIdRuleSummary}</span>
                      </div>
                      {liveIdTestResult && (
                        <div
                          className={`text-[11px] font-bold flex items-center gap-1.5 ${
                            liveIdTestResult.valid ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          {liveIdTestResult.valid ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" />
                          )}
                          <span>{liveIdTestResult.reasonAr}</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-muted-foreground">جرّب رقم:</span>
                      <input
                        type="text"
                        dir="ltr"
                        data-testid="id-rule-test-input"
                        value={idTestSample}
                        onChange={(e) => setIdTestSample(e.target.value)}
                        placeholder="1012345678"
                        className="w-40 h-9 rounded-lg border border-border bg-background px-2.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Bottom flags + Save */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-5">
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManage}
                        checked={acceptedInBanks}
                        onChange={(e) => setAcceptedInBanks(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>مقبول في البنوك</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManage}
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>مفعّل</span>
                    </label>
                  </div>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : activeMeta.hasBankFields ? (
              /* ======== SPECIALIZED FORM: بنك (Banks with Code, SABB Code, Payroll Bank) ======== */
              <div className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="مثال: مصرف الراجحي"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Al Rajhi Bank"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">رمز البنك</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={bankCode}
                      onChange={(e) => setBankCode(e.target.value)}
                      placeholder="RJHI"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">
                      رمز البنك الخاص بـ SABB
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={sabbBankCode}
                      onChange={(e) => setSabbBankCode(e.target.value)}
                      placeholder="رمز التوجيه لبنك ساب..."
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  <label className="flex items-center justify-center gap-2.5 h-10 rounded-xl border border-border bg-background px-4 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={isPayrollDisbursementBank}
                      onChange={(e) => setIsPayrollDisbursementBank(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>بنك صرف الرواتب</span>
                  </label>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : activeMeta.hasDocumentBandFields ? (
              /* ======== SPECIALIZED FORM: المستندات (Document Band + Number + Alert Days) ======== */
              <div className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">نوع البند</label>
                    <select
                      disabled={!canManage}
                      value={docBandType}
                      onChange={(e) => setDocBandType(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {DOCUMENT_BAND_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="مثال: الهوية / عقد العمل / الجواز"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Identity / Contract / Passport"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">رقم المستند</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={docOrderNumber}
                      onChange={(e) => setDocOrderNumber(Number(e.target.value) || 0)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">عدد أيام التنبيه</label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      disabled={!canManage}
                      value={alertDaysBefore}
                      onChange={(e) => setAlertDaysBefore(Number(e.target.value) || 0)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : activeMeta.hasEvaluationFields ? (
              /* ======== SPECIALIZED FORM: التقيم (Job + Name Ar/En + Score Weight) ======== */
              <div className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الوظيفة</label>
                    <select
                      disabled={!canManage}
                      value={jobName}
                      onChange={(e) => setJobName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {availableJobOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="معيار التقييم بالعربية..."
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Evaluation criterion..."
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3.5 items-end">
                  <div className="space-y-1.5 max-w-sm">
                    <label className="block font-bold text-foreground/90">درجة</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canManage}
                      value={scoreWeight}
                      onChange={(e) => setScoreWeight(e.target.value)}
                      placeholder="مثال: 20"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : activeMeta.hasInsuranceCompanyFields ? (
              /* ======== SPECIALIZED FORM: شركه التامين ======== */
              <div className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="مثال: بوبا العربية / التعاونية"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Bupa Arabia"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">رقم المستند</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={policyDocumentNumber}
                      onChange={(e) => setPolicyDocumentNumber(e.target.value)}
                      placeholder="رقم البوليصة / المستند"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">تاريخ البداية</label>
                    <input
                      type="date"
                      disabled={!canManage}
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">تاريخ النهاية</label>
                    <input
                      type="date"
                      disabled={!canManage}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : activeMeta.hasInsuranceClassFields ? (
              /* ======== SPECIALIZED FORM: فئه التامين ======== */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto] gap-3.5 items-end text-xs">
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">شركة التأمين</label>
                  <select
                    disabled={!canManage}
                    value={insuranceCompanyName}
                    onChange={(e) => setInsuranceCompanyName(e.target.value)}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  >
                    <option value="">اختر ...</option>
                    {availableInsuranceCompanies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                  <input
                    type="text"
                    disabled={!canManage}
                    value={nameAr}
                    onChange={(e) => setNameAr(e.target.value)}
                    placeholder="مثال: VIP / فئة A"
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!canManage}
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    placeholder="VIP / Class A"
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>
                {canManage && (
                  <Button
                    type="button"
                    data-testid="lookup-save-btn"
                    onClick={handleSaveItem}
                    className="classera-btn-primary rounded-full font-bold text-xs h-10 px-6 gap-1.5 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {editingId ? "تحديث" : "حفظ"}
                  </Button>
                )}
              </div>
            ) : activeMeta.hasInsuranceAgeBracketFields ? (
              /* ======== SPECIALIZED FORM: اسم الفئة العمرية ======== */
              <div className="space-y-3.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={nameAr}
                      onChange={(e) => setNameAr(e.target.value)}
                      placeholder="مثال: الفئة 18-35 سنة"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                    <input
                      type="text"
                      dir="ltr"
                      disabled={!canManage}
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Age 18-35"
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">العمر من</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canManage}
                      value={ageFrom}
                      onChange={(e) => setAgeFrom(Number(e.target.value) || 0)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">العمر إلى</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      disabled={!canManage}
                      value={ageTo}
                      onChange={(e) => setAgeTo(Number(e.target.value) || 0)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">شركة التأمين</label>
                    <select
                      disabled={!canManage}
                      value={insuranceCompanyName}
                      onChange={(e) => {
                        setInsuranceCompanyName(e.target.value);
                        setInsuranceClassName("");
                      }}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {availableInsuranceCompanies.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">فئة التأمين</label>
                    <select
                      disabled={!canManage}
                      value={insuranceClassName}
                      onChange={(e) => setInsuranceClassName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {availableInsuranceClasses.map((cl) => (
                        <option key={cl} value={cl}>
                          {cl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الجنس</label>
                    <select
                      disabled={!canManage}
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {INSURANCE_GENDER_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">صلة القرابة</label>
                    <select
                      disabled={!canManage}
                      value={kinshipRelation}
                      onChange={(e) => setKinshipRelation(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {INSURANCE_KINSHIP_OPTIONS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-3.5 items-end">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">مبلغ التأمين</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={insuranceAmount}
                      onChange={(e) => setInsuranceAmount(Number(e.target.value) || 0)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                  <label className="flex items-center justify-center gap-2.5 h-10 rounded-xl border border-border bg-background px-4 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={isMarried}
                      onChange={(e) => setIsMarried(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>متزوج</span>
                  </label>
                  <label className="flex items-center justify-center gap-2.5 h-10 rounded-xl border border-border bg-background px-4 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={isEmployee}
                      onChange={(e) => setIsEmployee(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>موظف</span>
                  </label>
                  {canManage && (
                    <Button
                      type="button"
                      data-testid="lookup-save-btn"
                      onClick={handleSaveItem}
                      className="classera-btn-primary rounded-full font-bold text-xs h-10 px-8 gap-1.5 cursor-pointer"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {editingId ? "تحديث" : "حفظ"}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              /* ======== STANDARD & EXTENDED FORM (Work Data + Inquiry + Contract Types/Clauses) ======== */
              <div
                className={`grid grid-cols-1 gap-3.5 items-end text-xs ${
                  activeMeta.hasLevelType
                    ? "md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_180px_auto]"
                    : activeMeta.hasLinkedLeaves ||
                        activeMeta.hasPenaltyAndActive ||
                        activeMeta.hasAjeerFlag ||
                        activeMeta.hasDetailsAndActive
                      ? "md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]"
                      : "md:grid-cols-[1fr_1fr_auto]"
                }`}
              >
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                  <input
                    type="text"
                    disabled={!canManage}
                    value={nameAr}
                    onChange={(e) => setNameAr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveItem();
                    }}
                    placeholder={`أدخل ${activeMeta.titleAr} بالعربية...`}
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!canManage}
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleSaveItem();
                    }}
                    placeholder="English name..."
                    className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                  />
                </div>

                {activeMeta.hasPenaltyAndActive && (
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الجزاء</label>
                    <select
                      disabled={!canManage}
                      value={penaltyName}
                      onChange={(e) => setPenaltyName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      <option value="">اختر ...</option>
                      {INQUIRY_PENALTY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {activeMeta.hasAjeerFlag && (
                  <label className="flex items-center justify-center gap-2.5 h-10 rounded-xl border border-border bg-background px-4 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={isAjeer}
                      onChange={(e) => setIsAjeer(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span>أجير</span>
                  </label>
                )}

                {activeMeta.hasDetailsAndActive && (
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">تفاصيل</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="تفاصيل بند العقد..."
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    />
                  </div>
                )}

                {activeMeta.hasLinkedLeaves && (
                  <div className="space-y-1.5 relative">
                    <label className="block font-bold text-foreground/90">الإجازات المرتبطة</label>
                    <button
                      type="button"
                      disabled={!canManage}
                      onClick={() => setLeavePickerOpen((o) => !o)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs text-start truncate flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <span className="truncate text-foreground/85">
                        {linkedLeaves.length > 0 ? linkedLeaves.join("، ") : "اختر ..."}
                      </span>
                      <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                        {linkedLeaves.length > 0 ? `(${linkedLeaves.length})` : "▾"}
                      </span>
                    </button>
                    {leavePickerOpen && canManage && (
                      <div className="absolute top-16 start-0 end-0 z-30 rounded-xl border border-border bg-card p-2 shadow-xl space-y-1 max-h-48 overflow-y-auto">
                        {availableLeaveOptions.map((leaveName) => (
                          <label
                            key={leaveName}
                            className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={linkedLeaves.includes(leaveName)}
                              onChange={() => toggleLinkedLeave(leaveName)}
                              className="accent-primary"
                            />
                            <span className="text-xs font-semibold">{leaveName}</span>
                          </label>
                        ))}
                        <div className="pt-1 border-t border-border/60 flex justify-end">
                          <button
                            type="button"
                            onClick={() => setLeavePickerOpen(false)}
                            className="text-[11px] font-bold text-primary px-2 py-0.5 cursor-pointer"
                          >
                            تم
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeMeta.hasLevelType && (
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">النوع</label>
                    <select
                      disabled={!canManage}
                      value={levelType}
                      onChange={(e) => setLevelType(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                    >
                      {JOB_LEVEL_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {canManage && (
                  <Button
                    type="button"
                    data-testid="lookup-save-btn"
                    onClick={handleSaveItem}
                    className="classera-btn-primary rounded-full font-bold text-xs h-10 px-6 gap-1.5 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {editingId ? "تحديث" : "حفظ"}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Focus HRMS Modern Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={`بحث في ${activeMeta.titleAr}...`}
                className="w-full h-9 rounded-full border border-border/80 bg-background ps-8 pe-3 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportCsv}
                className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                تصدير Excel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handlePrintPdf}
                className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-primary" />
                طباعة PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetFilters}
                title="إعادة ضبط الفلاتر"
                className="rounded-full text-xs font-bold h-8 px-3 gap-1 text-muted-foreground cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                إعادة ضبط
              </Button>
            </div>
          </div>

          {/* Focus HRMS Clean M3 Table with Inline Column Filters */}
          <div className="rounded-2xl border border-border/80 overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="classera-table-head">
                    <th className="py-3 px-4 text-start">الاسم بالعربية</th>
                    <th className="py-3 px-4 text-start">الاسم بالإنجليزية</th>
                    {activeMeta.hasLevelType && <th className="py-3 px-4 text-start">النوع</th>}
                    {activeMeta.hasLinkedLeaves && (
                      <th className="py-3 px-4 text-start">الإجازات المرتبطة</th>
                    )}
                    {activeMeta.hasPenaltyAndActive && (
                      <>
                        <th className="py-3 px-4 text-start">الجزاء</th>
                        <th className="py-3 px-4 text-center">تفعيل / إيقاف</th>
                      </>
                    )}
                    {activeMeta.hasBankFields && (
                      <>
                        <th className="py-3 px-4 text-start">رمز البنك</th>
                        <th className="py-3 px-4 text-start">رمز SABB</th>
                        <th className="py-3 px-4 text-center">بنك صرف الرواتب</th>
                      </>
                    )}
                    {activeMeta.hasIdRuleFields && (
                      <>
                        <th className="py-3 px-4 text-start">الكود</th>
                        <th className="py-3 px-4 text-start">قاعدة التحقق</th>
                        <th className="py-3 px-4 text-center">مقبول في البنوك</th>
                        <th className="py-3 px-4 text-center">مفعّل</th>
                      </>
                    )}
                    {activeMeta.hasAjeerFlag && (
                      <th className="py-3 px-4 text-center">أجير</th>
                    )}
                    {activeMeta.hasDetailsAndActive && (
                      <>
                        <th className="py-3 px-4 text-start">تفاصيل</th>
                        <th className="py-3 px-4 text-center">تفعيل</th>
                      </>
                    )}
                    {activeMeta.hasDocumentBandFields && (
                      <>
                        <th className="py-3 px-4 text-start">رقم المستند</th>
                        <th className="py-3 px-4 text-start">عدد أيام التنبيه</th>
                        <th className="py-3 px-4 text-start">نوع البند</th>
                      </>
                    )}
                    {activeMeta.hasEvaluationFields && (
                      <>
                        <th className="py-3 px-4 text-start">درجة</th>
                        <th className="py-3 px-4 text-start">الوظيفة</th>
                      </>
                    )}
                    {activeMeta.hasInsuranceCompanyFields && (
                      <>
                        <th className="py-3 px-4 text-start">رقم المستند</th>
                        <th className="py-3 px-4 text-start">تاريخ البداية</th>
                        <th className="py-3 px-4 text-start">تاريخ النهاية</th>
                      </>
                    )}
                    {activeMeta.hasInsuranceClassFields && (
                      <th className="py-3 px-4 text-start">شركة التأمين</th>
                    )}
                    {activeMeta.hasInsuranceAgeBracketFields && (
                      <>
                        <th className="py-3 px-4 text-start">العمر من</th>
                        <th className="py-3 px-4 text-start">العمر إلى</th>
                        <th className="py-3 px-4 text-start">فئة التأمين</th>
                        <th className="py-3 px-4 text-start">شركة التأمين</th>
                        <th className="py-3 px-4 text-start">الجنس</th>
                        <th className="py-3 px-4 text-start">صلة القرابة</th>
                        <th className="py-3 px-4 text-start">مبلغ التأمين</th>
                        <th className="py-3 px-4 text-center">موظف</th>
                        <th className="py-3 px-4 text-center">متزوج</th>
                      </>
                    )}
                    <th className="py-3 px-4 text-end w-28">الإجراءات</th>
                  </tr>
                  {/* Inline Per-Column Filter Row */}
                  <tr className="bg-muted/20 border-b border-border/60">
                    <th className="p-2">
                      <input
                        type="text"
                        value={filterAr}
                        onChange={(e) => {
                          setFilterAr(e.target.value);
                          setPage(1);
                        }}
                        placeholder="تصفية بالعربية..."
                        className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                      />
                    </th>
                    <th className="p-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={filterEn}
                        onChange={(e) => {
                          setFilterEn(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Filter..."
                        className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                      />
                    </th>
                    {extraColumnsCount > 0 && (
                      <th className="p-2" colSpan={extraColumnsCount}>
                        <input
                          type="text"
                          value={filterExtra}
                          onChange={(e) => {
                            setFilterExtra(e.target.value);
                            setPage(1);
                          }}
                          placeholder="تصفية بالحقول الإضافية..."
                          className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                        />
                      </th>
                    )}
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {pagedItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3 + extraColumnsCount}
                        className="py-10 text-center text-muted-foreground"
                      >
                        لا توجد بيانات مطابقة حالياً في «{activeMeta.titleAr}».
                      </td>
                    </tr>
                  ) : (
                    pagedItems.map((row) => {
                      const rowActive = row.isActive ?? true;
                      return (
                        <tr key={row.id} className="classera-table-row">
                          <td className="py-3 px-4 font-bold text-foreground">{row.nameAr}</td>
                          <td
                            dir="ltr"
                            className="py-3 px-4 text-start text-muted-foreground font-mono"
                          >
                            {row.nameEn || "—"}
                          </td>
                          {activeMeta.hasLevelType && (
                            <td className="py-3 px-4 font-semibold text-foreground/90">
                              {row.levelType || "افتراضي"}
                            </td>
                          )}
                          {activeMeta.hasLinkedLeaves && (
                            <td className="py-3 px-4 text-muted-foreground max-w-[260px] truncate">
                              {(row.linkedLeaves ?? []).join("، ") || "—"}
                            </td>
                          )}
                          {activeMeta.hasPenaltyAndActive && (
                            <>
                              <td className="py-3 px-4 font-semibold text-foreground/90">
                                {row.penaltyName || "—"}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() => handleToggleRowActive(row.id)}
                                  className={`rounded-full px-3 py-0.5 text-[10px] font-bold border transition-colors cursor-pointer ${
                                    rowActive
                                      ? "bg-primary/10 text-primary border-primary/30"
                                      : "bg-muted text-muted-foreground border-border"
                                  }`}
                                >
                                  {rowActive ? "مفعّل" : "موقوف"}
                                </button>
                              </td>
                            </>
                          )}
                          {activeMeta.hasBankFields && (
                            <>
                              <td dir="ltr" className="py-3 px-4 font-mono font-bold text-primary">
                                {row.bankCode || "—"}
                              </td>
                              <td dir="ltr" className="py-3 px-4 font-mono text-muted-foreground">
                                {row.sabbBankCode || "—"}
                              </td>
                              <td className="py-3 px-4 text-center">
                                {row.isPayrollDisbursementBank ? (
                                  <Badge
                                    variant="outline"
                                    className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300 gap-1"
                                  >
                                    <Check className="h-3 w-3" />
                                    معتمد
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                            </>
                          )}
                          {activeMeta.hasIdRuleFields && (
                            <>
                              <td dir="ltr" className="py-3 px-4 font-mono font-bold text-primary">
                                {row.idCode || "—"}
                              </td>
                              <td className="py-3 px-4 text-foreground/85">
                                {formatIdValidationRuleAr(row)}
                              </td>
                              <td className="py-3 px-4 text-center">
                                {row.acceptedInBanks ? (
                                  <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() => handleToggleRowActive(row.id)}
                                  className="inline-flex items-center justify-center cursor-pointer"
                                  title={rowActive ? "مفعّل" : "موقوف"}
                                >
                                  {rowActive ? (
                                    <Check className="h-4 w-4 text-primary" />
                                  ) : (
                                    <X className="h-4 w-4 text-muted-foreground" />
                                  )}
                                </button>
                              </td>
                            </>
                          )}
                          {activeMeta.hasAjeerFlag && (
                            <td className="py-3 px-4 text-center">
                              {row.isAjeer ? (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] font-bold bg-primary/10 text-primary border-primary/25"
                                >
                                  أجير
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                          )}
                          {activeMeta.hasDetailsAndActive && (
                            <>
                              <td className="py-3 px-4 text-muted-foreground max-w-[260px] truncate">
                                {row.details || "—"}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() => handleToggleRowActive(row.id)}
                                  className={`rounded-full px-3 py-0.5 text-[10px] font-bold border transition-colors cursor-pointer ${
                                    rowActive
                                      ? "bg-primary/10 text-primary border-primary/30"
                                      : "bg-muted text-muted-foreground border-border"
                                  }`}
                                >
                                  {rowActive ? "مفعّل" : "موقوف"}
                                </button>
                              </td>
                            </>
                          )}
                          {activeMeta.hasDocumentBandFields && (
                            <>
                              <td className="py-3 px-4 font-mono font-bold text-foreground">
                                {row.docOrderNumber ?? 0}
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-primary">
                                {row.alertDaysBefore ?? 0}
                              </td>
                              <td className="py-3 px-4 font-semibold text-foreground/90">
                                {row.docBandType || "—"}
                              </td>
                            </>
                          )}
                          {activeMeta.hasEvaluationFields && (
                            <>
                              <td className="py-3 px-4 font-mono font-bold text-primary">
                                {row.scoreWeight ?? 0}
                              </td>
                              <td className="py-3 px-4 font-semibold text-foreground/90">
                                {row.jobName || "—"}
                              </td>
                            </>
                          )}
                          {activeMeta.hasInsuranceCompanyFields && (
                            <>
                              <td dir="ltr" className="py-3 px-4 font-mono font-bold text-primary">
                                {row.policyDocumentNumber || "—"}
                              </td>
                              <td dir="ltr" className="py-3 px-4 font-mono text-muted-foreground">
                                {row.startDate || "—"}
                              </td>
                              <td dir="ltr" className="py-3 px-4 font-mono text-muted-foreground">
                                {row.endDate || "—"}
                              </td>
                            </>
                          )}
                          {activeMeta.hasInsuranceClassFields && (
                            <td className="py-3 px-4 font-semibold text-foreground/90">
                              {row.insuranceCompanyName || "—"}
                            </td>
                          )}
                          {activeMeta.hasInsuranceAgeBracketFields && (
                            <>
                              <td className="py-3 px-4 font-mono">{row.ageFrom ?? 0}</td>
                              <td className="py-3 px-4 font-mono">{row.ageTo ?? 0}</td>
                              <td className="py-3 px-4 font-semibold">
                                {row.insuranceClassName || "—"}
                              </td>
                              <td className="py-3 px-4 font-semibold">
                                {row.insuranceCompanyName || "—"}
                              </td>
                              <td className="py-3 px-4">{row.gender || "الكل"}</td>
                              <td className="py-3 px-4">{row.kinshipRelation || "الكل"}</td>
                              <td className="py-3 px-4 font-mono font-bold text-primary">
                                {(row.insuranceAmount ?? 0).toLocaleString()}
                              </td>
                              <td className="py-3 px-4 text-center">
                                {row.isEmployee ? (
                                  <Check className="h-4 w-4 text-emerald-600 mx-auto" />
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-center">
                                {row.isMarried ? (
                                  <Check className="h-4 w-4 text-primary mx-auto" />
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                            </>
                          )}
                          <td className="py-2.5 px-4">
                            {canManage && (
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleStartEdit(row)}
                                  title="تعديل"
                                  className="h-7 w-7 p-0 rounded-lg text-primary hover:bg-primary/10 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDelete(row.id)}
                                  title="حذف"
                                  className="h-7 w-7 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              {[5, 10, 20].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  className={`h-7 min-w-7 px-2 rounded-md font-mono font-bold transition-colors cursor-pointer ${
                    pageSize === size
                      ? "bg-muted text-foreground border border-border"
                      : "hover:bg-muted/60"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded-md border border-border/70 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة السابقة"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <span className="h-7 min-w-7 px-2 rounded-md bg-muted text-foreground font-mono font-bold flex items-center justify-center">
                {safePage}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 rounded-md border border-border/70 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة التالية"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-semibold ms-1">
                صفحة {safePage} من {totalPages} ({filteredItems.length} عنصر)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
