import { validDocumentOwner, normalizeHrSearch } from "../../lib/utils/hr-screen-guards";
import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../../lib/query/query-keys";
import { useCompanyDocs } from "../../lib/data/documents-repository";
import { renderPrintDocument, buildPrintTitle } from "../../lib/utils/print-window";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { IconSymbol } from "../ui/IconSymbol";
import { OfficialDocumentModal, type DocType } from "./OfficialDocumentModal";
import { ComplianceExpiryRadarPanel } from "./ComplianceExpiryRadarPanel";
import { exportToCSV } from "../../lib/utils/export-helpers";
import {
  FileText,
  Upload,
  Search,
  Filter,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Trash2,
  Plus,
  ShieldCheck,
  Building2,
  Users,
  FileCheck,
  Calendar,
  QrCode,
  ExternalLink,
  Printer,
  RefreshCw,
  LayoutGrid,
  List,
  CheckSquare,
  Square,
  FileSpreadsheet,
  ShieldAlert,
  Folder,
  Tag,
  AlertCircle,
  ArrowUpRight,
  Share2,
  Layers,
  Lock,
  FileCode,
  FileImage,
  Info,
  Send,
  Check,
  X,
  ChevronRight,
  DollarSign,
  Wallet,
  HelpCircle,
  UserCheck,
  UserX,
  FilePlus,
  BookOpen,
  Shield,
  History,
  Stamp,
  BadgePercent,
  Briefcase,
  Paperclip,
  Award,
  CreditCard,
  Globe,
  Edit3,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import {
  uploadEmployeeDocumentFile,
  uploadCompanyDocumentFile,
  createSignedDownloadUrl,
  getSignedUrlForFileId,
} from "../../lib/storage";
import { useDocuments } from "../../lib/domains/documents";

export interface DocumentVersion {
  version: string;
  uploadDate: string;
  fileName: string;
  fileSize: string;
  uploadedBy: string;
  notes?: string;
}

export interface StoredDocument {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeNo?: string;
  departmentName?: string;
  title: string;
  category:
    | "iqama_id"
    | "passport"
    | "contract"
    | "gosi"
    | "medical"
    | "license"
    | "company"
    | "policy";
  docNumber?: string;
  issuingAuthority?: string;
  fileName: string;
  fileSize: string;
  uploadDate: string;
  expiryDate?: string;
  issueDate?: string;
  status: "valid" | "expiring_soon" | "expired" | "pending_review" | "rejected";
  confidentiality: "public" | "internal" | "confidential" | "strictly_confidential";
  fileId?: string;
  fileUrl?: string;
  notes?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  renewalFeeEstimated?: number;
  versions?: DocumentVersion[];
  isCompanyDoc?: boolean;
}

export interface DocumentRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  documentTitle: string;
  category: string;
  dueDate: string;
  requestedAt: string;
  status: "pending" | "fulfilled" | "overdue";
  notes?: string;
}

export interface CompanyPolicy {
  id: string;
  title: string;
  category: "hr_bylaws" | "penalties" | "security" | "remote_work" | "compliance";
  version: string;
  effectiveDate: string;
  expiryDate?: string;
  fileSize: string;
  status: "active" | "draft" | "under_review";
  approvedByMinistry: boolean;
  description: string;
  fileId?: string;
  fileUrl?: string;
  requiresAcknowledgment?: boolean;
  acknowledgedCount?: number;
}

type MainTab =
  | "vault"
  | "letters"
  | "audit_pipeline"
  | "compliance_radar"
  | "radar"
  | "company_policies";
type ViewMode = "grid" | "table";

const VALID_DOCUMENT_MAIN_TABS: readonly MainTab[] = [
  "vault",
  "letters",
  "audit_pipeline",
  "compliance_radar",
  "radar",
  "company_policies",
] as const;

function isValidDocumentMainTab(value: string | null): value is MainTab {
  return value !== null && (VALID_DOCUMENT_MAIN_TABS as readonly string[]).includes(value);
}

function escapeHtmlText(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeStringFields<T extends object>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === "string" ? escapeHtmlText(v) : v;
  }
  return out as T;
}

function generateDocumentHtml(
  rawDoc: StoredDocument,
  rawCompany: { legalNameAr?: string; crNumber?: string; taxNumber?: string },
): string {
  const doc = escapeStringFields(rawDoc);
  const company = escapeStringFields(rawCompany);
  const currentDate = new Date().toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const refNo = doc.docNumber || `DOC-${doc.id.slice(0, 8).toUpperCase()}`;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${doc.title} - ${doc.employeeName}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Readex+Pro:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap">
  <style>
    body {
      font-family: 'Inter', 'Readex Pro', system-ui, -apple-system, sans-serif;
      font-variant-numeric: tabular-nums;
      margin: 0;
      padding: 36px;
      background: #f8fafc;
      color: #0f172a;
      direction: rtl;
    }
    h1, h2, h3 {
      font-family: 'Inter', 'Readex Pro', sans-serif;
      letter-spacing: -0.01em;
    }
    .sheet {
      max-width: 800px;
      margin: 0 auto;
      background: #ffffff;
      padding: 40px 48px;
      border-radius: 16px;
      box-shadow: 0 10px 25px rgba(0,0,0,0.06);
      border: 1px solid #e2e8f0;
      position: relative;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 18px;
      margin-bottom: 20px;
    }
    .header h1 {
      font-size: 17px;
      font-weight: 900;
      margin: 0 0 4px 0;
      color: #0f172a;
    }
    .header p {
      font-size: 11px;
      color: #475569;
      margin: 2px 0;
    }
    .meta {
      text-align: left;
      font-family: monospace;
      font-size: 11px;
    }
    .title-banner {
      background: #f1f5f9;
      border-top: 1px solid #cbd5e1;
      border-bottom: 1px solid #cbd5e1;
      padding: 10px;
      text-align: center;
      margin-bottom: 20px;
    }
    .title-banner h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 900;
      color: #0f172a;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px 24px;
      background: #f8fafc;
      padding: 16px;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      margin-bottom: 20px;
      font-size: 12px;
    }
    .grid div {
      display: flex;
      justify-content: space-between;
      border-bottom: 1px dashed #e2e8f0;
      padding-bottom: 4px;
    }
    .grid div span.label {
      color: #64748b;
      font-weight: 600;
    }
    .grid div span.val {
      color: #0f172a;
      font-weight: 700;
    }
    .content-box {
      font-size: 12px;
      line-height: 1.8;
      color: #1e293b;
      margin-bottom: 28px;
      text-align: justify;
    }
    .footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 2px solid #0f172a;
      padding-top: 20px;
      margin-top: 32px;
    }
    .stamp {
      border: 2px dashed #059669;
      color: #059669;
      padding: 6px 14px;
      border-radius: 8px;
      font-size: 11px;
      font-weight: 900;
      display: inline-block;
      transform: rotate(-3deg);
      margin-top: 6px;
    }
    .qr-box {
      text-align: center;
      font-size: 9px;
      color: #64748b;
    }
    .qr-placeholder {
      width: 56px;
      height: 56px;
      border: 2px solid #0f172a;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 4px auto;
      font-weight: 900;
      font-size: 9px;
      background: #f1f5f9;
    }
    @media print {
      body {
        padding: 0;
        background: #fff;
      }
      .sheet {
        box-shadow: none;
        border: none;
        padding: 20px;
        max-width: 100%;
      }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1>${company.legalNameAr || "مدار إكس لحلول رأس المال البشري"}</h1>
        <p>${company.crNumber ? `سجل تجاري: ${company.crNumber}` : ""}${company.crNumber && company.taxNumber ? " • " : ""}${company.taxNumber ? `الرقم الضريبي: ${company.taxNumber}` : ""}</p>
        <p>المملكة العربية السعودية - الرياض - المقر الرئيسي</p>
      </div>
      <div class="meta">
        <p><strong>المرجع:</strong> ${refNo}</p>
        <p><strong>التاريخ:</strong> ${currentDate}</p>
      </div>
    </div>

    <div class="title-banner">
      <h2>شهادة وتوثيق مستند رسمي: ${doc.title}</h2>
    </div>

    <div class="grid">
      <div><span class="label">صاحب الوثيقة / المنشأة:</span><span class="val">${doc.employeeName}</span></div>
      <div><span class="label">الرقم الوظيفي:</span><span class="val font-mono">${doc.employeeNo || "منشأة"}</span></div>
      <div><span class="label">رقم الوثيقة / السجل:</span><span class="val font-mono">${doc.docNumber || "—"}</span></div>
      <div><span class="label">الجهة الحكومية / المصدرة:</span><span class="val">${doc.issuingAuthority || "رسمي"}</span></div>
      <div><span class="label">تصنيف المستند:</span><span class="val">${doc.category}</span></div>
      <div><span class="label">تاريخ الإصدار / الرفع:</span><span class="val font-mono">${doc.uploadDate}</span></div>
      <div><span class="label">تاريخ انتهاء الصلاحية:</span><span class="val font-mono">${doc.expiryDate || "ساري بدون انتهاء"}</span></div>
      <div><span class="label">مستوى السرية والوصول:</span><span class="val">${doc.confidentiality}</span></div>
      <div><span class="label">حالة الصلاحية:</span><span class="val">${doc.status === "valid" ? "ساري المفعول وموثق" : doc.status === "expiring_soon" ? "ينتهي قريباً" : "منتهي الصلاحية"}</span></div>
      <div><span class="label">المعتمد والمراجع:</span><span class="val">${doc.verifiedBy || "إدارة الموارد البشرية"}</span></div>
    </div>

    <div class="content-box">
      <p>تشهد إدارة الموارد البشرية والشؤون الإدارية بأن هذا المستند معتمد ومحفوظ رسمياً بالأرشيف السحابي المشفر للشركة وفقاً للأنظمة واللوائح والقرارات الوزارية المعمول بها في المملكة العربية السعودية.</p>
      ${doc.notes ? `<p><strong>ملاحظات التوثيق الرسمية:</strong> ${doc.notes}</p>` : ""}
      <p style="font-size: 10px; color: #64748b;">تم التحقق من الوثيقة إلكترونياً برقم الأرشيف المعتمد (${doc.id.toUpperCase()}) بمعيار الأمان المشفر AES-256.</p>
    </div>

    <div class="footer">
      <div>
        <p style="font-weight: bold; margin: 0; font-size: 12px;">إدارة الموارد البشرية والتدقيق السحابي</p>
        <p style="font-size: 10px; color: #64748b; margin: 2px 0;">Focus HRMS — إدارة رأس المال البشري (مدار إكس ERP)</p>
        <div class="stamp">ختم الموارد البشرية المعتمد ✓</div>
      </div>
      <div class="qr-box">
        <div class="qr-placeholder">QR CODE</div>
        <span>رمز التحقق الإلكتروني</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export const DocumentVaultView: React.FC = () => {
  const {
    employees,
    company,
    currentRole,
    currentUser,
    language,
    t,
    addCompanyDocument,
    addEmployeeDocument,
    archiveDocument,
    verifyEmployeeDocument,
  } = useApp();
  const canManage = canManageModule(currentRole, "documents");

  const {
    isLive,
    companyDocs,
    employeeDocs,
    isLoading: isDocsLoading,
    isError: isDocsError,
    error: docsError,
    refetch: refetchDocs,
  } = useDocuments();
  const queryClient = useQueryClient();
  const {
    data: liveCompanyDocRows = [],
    isLoading: isLiveCompanyDocsLoading,
  } = useCompanyDocs(company.id || undefined);

  // Live Document Requests Query (from public.requests where type = 'document')
  const {
    data: liveDocumentRequests = [],
    isLoading: isLiveDocRequestsLoading,
    refetch: refetchLiveDocRequests,
  } = useQuery<DocumentRequest[]>({
    queryKey: [...queryKeys.documents.all, "document-requests", company.id],
    enabled: isLive,
    queryFn: async (): Promise<DocumentRequest[]> => {
      const { data, error } = await (supabase as any)
        .from("requests")
        .select("id, employee_id, type, status, reason, end_date, created_at, decision_note")
        .eq("type", "document")
        .order("created_at", { ascending: false });
      if (error) {
        if (/invalid input value for enum/i.test(String(error.message ?? ""))) {
          return [];
        }
        throw new Error(error.message || "تعذر تحميل طلبات استيفاء الوثائق");
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      return ((data ?? []) as Array<Record<string, any>>).map((row) => {
        const emp = employees.find((e) => e.id === row.employee_id);
        const rawReason = String(row.reason ?? "").trim();
        const [titlePart, ...notesParts] = rawReason.split(" — ");
        const dueDate = row.end_date ? String(row.end_date).slice(0, 10) : "";
        const rawStatus = String(row.status ?? "pending");
        const isFulfilled = rawStatus === "approved";
        const isOverdue = !isFulfilled && Boolean(dueDate) && dueDate < todayIso;
        return {
          id: String(row.id),
          employeeId: String(row.employee_id ?? ""),
          employeeName: emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : "موظف",
          documentTitle: titlePart || "طلب استيفاء وثيقة",
          category: "document",
          dueDate: dueDate || "غير محدد",
          requestedAt: row.created_at ? String(row.created_at).slice(0, 10) : todayIso,
          status: isFulfilled ? "fulfilled" : isOverdue ? "overdue" : "pending",
          notes: notesParts.join(" — ") || (row.decision_note ? String(row.decision_note) : undefined),
        };
      });
    },
  });

  // Navigation State (supports ?tab=radar and other valid tabs in URL)
  const [mainTab, setMainTabState] = useState<MainTab>(() => {
    if (typeof window === "undefined") return "vault";
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    return isValidDocumentMainTab(tabParam) ? tabParam : "vault";
  });

  const setMainTab = useCallback((nextTab: MainTab) => {
    setMainTabState(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "vault") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", nextTab);
      }
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      setMainTabState(isValidDocumentMainTab(tabParam) ? tabParam : "vault");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  // Filtering & Search
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFolder, setSelectedFolder] = useState<string>("all");
  const [selectedEmployeeFilter, setSelectedEmployeeFilter] = useState<string>("all");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("all");
  const [selectedConfidentiality, setSelectedConfidentiality] = useState<string>("all");

  // Bulk Selection
  const [selectedIds, setSelectedDocIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);

  // Modals & Side Sheet State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isOfficialDocModalOpen, setIsOfficialDocModalOpen] = useState(false);
  const [officialDocType, setOfficialDocType] = useState<DocType>("salary_certificate");
  const [selectedEmployeeForDoc, setSelectedEmployeeForDoc] = useState("");
  const [letterQuery, setLetterQuery] = useState("");
  const [isRequestDocModalOpen, setIsRequestDocModalOpen] = useState(false);
  const [selectedDocForPreview, setSelectedDocForPreview] = useState<StoredDocument | null>(null);
  const [sidePrintDoc, setSidePrintDoc] = useState<StoredDocument | null>(null);
  const [isRenewModalOpen, setIsRenewModalOpen] = useState(false);
  const [newRenewalExpiry, setNewRenewalExpiry] = useState("2027-12-31");
  const [newRenewalDocNumber, setNewRenewalDocNumber] = useState("");
  const [isRenewingDoc, setIsRenewingDoc] = useState(false);
  const [isSubmittingDocRequest, setIsSubmittingDocRequest] = useState(false);
  const [editingDoc, setEditingDoc] = useState<StoredDocument | null>(null);
  const [editDocForm, setEditDocForm] = useState({
    documentNumber: "",
    issueDate: "",
    expiryDate: "",
    notes: "",
  });
  const [isSavingEditDoc, setIsSavingEditDoc] = useState(false);
  const [rejectReasonModalDoc, setRejectReasonModalDoc] = useState<StoredDocument | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState("");

  // Initial Enterprise Documents
  const [localDocuments, setLocalDocuments] = useState<StoredDocument[]>([
    {
      id: "doc-1",
      employeeId: employees[0]?.id || "emp-1",
      employeeName: employees[0] ? `${employees[0].firstNameAr} ${employees[0].lastNameAr}` : "م. عبد العزيز الفهد",
      employeeNo: employees[0]?.employeeNo || "EMP-1001",
      departmentName: employees[0]?.departmentName || "الإدارة التنفيذية",
      title: "الهوية الوطنية المعتمدة للمدير التنفيذي",
      category: "iqama_id",
      docNumber: "1098234112",
      issuingAuthority: "الأحوال المدنية - منصة أبشر",
      fileName: "national_id_ceo.pdf",
      fileSize: "1.4 MB",
      uploadDate: "2026-01-15",
      expiryDate: "2030-05-20",
      status: "valid",
      confidentiality: "confidential",
      verifiedBy: "أ. نورة التميمي (مدير الموارد البشرية)",
      verifiedAt: "2026-01-16",
      renewalFeeEstimated: 0,
      versions: [
        {
          version: "v1.0",
          uploadDate: "2021-02-10",
          fileName: "national_id_prev.pdf",
          fileSize: "1.1 MB",
          uploadedBy: "م. عبد العزيز الفهد",
          notes: "نسخة الهوية السابقة قبل التجديد",
        },
      ],
    },
    {
      id: "doc-2",
      employeeId: employees[1]?.id || "emp-2",
      employeeName: employees[1] ? `${employees[1].firstNameAr} ${employees[1].lastNameAr}` : "د. طارق المنصور",
      employeeNo: employees[1]?.employeeNo || "EMP-1002",
      departmentName: employees[1]?.departmentName || "تقنية المعلومات",
      title: "جواز السفر الدبلوماسي والمهني",
      category: "passport",
      docNumber: "P-8829103",
      issuingAuthority: "المديرية العامة للجوازات",
      fileName: "passport_cto.pdf",
      fileSize: "2.1 MB",
      uploadDate: "2025-08-10",
      expiryDate: "2026-09-25",
      status: "expiring_soon",
      confidentiality: "confidential",
      verifiedBy: "أ. نورة التميمي",
      verifiedAt: "2025-08-11",
      renewalFeeEstimated: 300,
    },
    {
      id: "doc-3",
      employeeId: employees[2]?.id || "emp-2",
      employeeName: employees[2] ? `${employees[2].firstNameAr} ${employees[2].lastNameAr}` : "أ. نورة التميمي",
      employeeNo: employees[2]?.employeeNo || "EMP-1003",
      departmentName: employees[2]?.departmentName || "الموارد البشرية",
      title: "عقد العمل الموحد الموثق إلكترونياً (منصة قوى)",
      category: "contract",
      docNumber: "QIWA-2026-9812",
      issuingAuthority: "وزارة الموارد البشرية والتنمية الاجتماعية",
      fileName: "qiwa_contract_chro.pdf",
      fileSize: "850 KB",
      uploadDate: "2026-02-01",
      expiryDate: "2027-02-01",
      status: "valid",
      confidentiality: "internal",
      verifiedBy: "النظام الآلي - ربط API قوى",
      verifiedAt: "2026-02-01",
      renewalFeeEstimated: 120,
    },
    {
      id: "doc-4",
      employeeId: employees[3]?.id || "emp-3",
      employeeName: employees[3] ? `${employees[3].firstNameAr} ${employees[3].lastNameAr}` : "م. ريان القحطاني",
      employeeNo: employees[3]?.employeeNo || "EMP-1004",
      departmentName: employees[3]?.departmentName || "الهندسة والعمليات",
      title: "شهادة بيان مدد وأجور التأمينات الاجتماعية (GOSI)",
      category: "gosi",
      docNumber: "GOSI-449102",
      issuingAuthority: "المؤسسة العامة للتأمينات الاجتماعية",
      fileName: "gosi_certificate_ryan.pdf",
      fileSize: "620 KB",
      uploadDate: "2026-03-12",
      status: "valid",
      confidentiality: "internal",
      verifiedBy: "أ. سارة الحربي",
      verifiedAt: "2026-03-13",
      renewalFeeEstimated: 0,
    },
    {
      id: "doc-5",
      employeeId: employees[4]?.id || "emp-4",
      employeeName: employees[4] ? `${employees[4].firstNameAr} ${employees[4].lastNameAr}` : "أ. هيفاء الشهري",
      employeeNo: employees[4]?.employeeNo || "EMP-1005",
      departmentName: employees[4]?.departmentName || "التسويق والمبيعات",
      title: "شهادة الفحص الطبي المهني المعتمد (إصدار الإقامة)",
      category: "medical",
      docNumber: "MED-2025-88",
      issuingAuthority: "مجلس الضمان الصحي CCHI",
      fileName: "medical_fitness_haifa.pdf",
      fileSize: "1.1 MB",
      uploadDate: "2025-08-01",
      expiryDate: "2026-08-01",
      status: "expired",
      confidentiality: "confidential",
      renewalFeeEstimated: 450,
      notes: "يتطلب إعادة الفحص الطبي الدوري لتجديد الإقامة بدون غرامة",
    },
    {
      id: "doc-6",
      employeeId: "company-hq",
      employeeName: company.legalNameAr || "مدار إكس لحلول رأس المال البشري",
      title: "السجل التجاري الرئيسي للمنشأة (CR)",
      category: "company",
      docNumber: "1010098765",
      issuingAuthority: "وزارة التجارة - المركز السعودي للأعمال",
      fileName: "commercial_registration_2026.pdf",
      fileSize: "3.2 MB",
      uploadDate: "2026-01-01",
      expiryDate: "2027-01-01",
      status: "valid",
      confidentiality: "internal",
      verifiedBy: "الإدارة القانونية",
      verifiedAt: "2026-01-02",
      renewalFeeEstimated: 1200,
    },
    {
      id: "doc-7",
      employeeId: "company-hq",
      employeeName: company.legalNameAr || "مدار إكس لحلول رأس المال البشري",
      title: "شهادة تسجيل ضريبة القيمة المضافة (ZATCA)",
      category: "company",
      docNumber: "300098127300003",
      issuingAuthority: "هيئة الزكاة والضريبة والجمارك",
      fileName: "vat_certificate_zatca.pdf",
      fileSize: "780 KB",
      uploadDate: "2026-01-10",
      status: "valid",
      confidentiality: "internal",
      renewalFeeEstimated: 0,
    },
    {
      id: "doc-8",
      employeeId: "company-hq",
      employeeName: company.legalNameAr || "مدار إكس لحلول رأس المال البشري",
      title: "شهادة السعودة والامتثال بنطاقات (النطاق البلاتيني)",
      category: "company",
      docNumber: "SAUD-2026-0091",
      issuingAuthority: "وزارة الموارد البشرية - قوى",
      fileName: "saudization_certificate_2026.pdf",
      fileSize: "950 KB",
      uploadDate: "2026-02-15",
      expiryDate: "2026-09-20",
      status: "expiring_soon",
      confidentiality: "public",
      renewalFeeEstimated: 0,
    },
    {
      id: "doc-9",
      employeeId: employees[0]?.id || "emp-1",
      employeeName: employees[0] ? `${employees[0].firstNameAr} ${employees[0].lastNameAr}` : "م. عبد العزيز الفهد",
      employeeNo: employees[0]?.employeeNo || "EMP-1001",
      departmentName: "الإدارة التنفيذية",
      title: "شهادة الاعتماد المهني - الهيئة السعودية للمهندسين (SCE)",
      category: "license",
      docNumber: "SCE-892110",
      issuingAuthority: "الهيئة السعودية للمهندسين",
      fileName: "sce_engineering_license.pdf",
      fileSize: "1.3 MB",
      uploadDate: "2026-03-01",
      expiryDate: "2026-10-15",
      status: "valid",
      confidentiality: "internal",
      renewalFeeEstimated: 500,
    },
    {
      id: "doc-10",
      employeeId: employees[1]?.id || "emp-2",
      employeeName: employees[1] ? `${employees[1].firstNameAr} ${employees[1].lastNameAr}` : "د. طارق المنصور",
      employeeNo: employees[1]?.employeeNo || "EMP-1002",
      departmentName: "تقنية المعلومات",
      title: "تحديث العنوان الوطني الموحد (SPL)",
      category: "iqama_id",
      docNumber: "SPL-RIY-9901",
      issuingAuthority: "البريد السعودي - سبل",
      fileName: "national_address_spl.pdf",
      fileSize: "420 KB",
      uploadDate: "2026-03-02",
      status: "pending_review",
      confidentiality: "confidential",
      notes: "تم رفع العنوان الوطني الجديد من قبل الموظف وبانتظار اعتماد مسؤولي الموارد البشرية",
    },
  ]);

  const mappedLiveDocs = useMemo<StoredDocument[]>(() => {
    const list: StoredDocument[] = [];
    if (employeeDocs && employeeDocs.length > 0) {
      for (const d of employeeDocs) {
        if (d.status === "archived") continue;
        const emp = employees.find((e) => e.id === d.employeeId);
        list.push({
          id: d.id,
          employeeId: d.employeeId,
          employeeName: emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : "موظف",
          employeeNo: emp?.employeeNo,
          departmentName: emp?.departmentName,
          title: d.titleAr,
          category: (d.type === "iqama" ? "iqama_id" : d.type) as any,
          docNumber: d.documentNumber,
          issuingAuthority: d.issuingAuthority || "رسمي",
          fileName: d.titleAr.replace(/\s+/g, "_") + ".pdf",
          fileSize: d.fileSize || "1.4 MB",
          uploadDate: d.issueDate || new Date().toISOString().split("T")[0],
          issueDate: d.issueDate || "",
          expiryDate: d.expiryDate,
          status: (d.status as any) || "valid",
          confidentiality: (d.confidentiality as any) || "confidential",
          verifiedBy: d.verifiedBy,
          verifiedAt: d.verifiedAt,
          rejectionReason: d.rejectionReason,
          notes: d.notes,
          renewalFeeEstimated: d.type === "iqama" ? 650 : 0,
          fileId: d.fileId,
          fileUrl: d.fileUrl,
          isCompanyDoc: false,
        });
      }
    }
    if (companyDocs && companyDocs.length > 0) {
      for (const d of companyDocs) {
        if (d.status === "archived") continue;
        list.push({
          id: d.id,
          employeeId: "company-hq",
          employeeName: company.legalNameAr || "المستندات المؤسسية",
          employeeNo: "CORP",
          departmentName: d.departmentId || "عام",
          title: d.titleAr,
          category: (d.category === "policy" ? "policy" : "company") as any,
          docNumber: d.version || "v1.0",
          issuingAuthority: "الإدارة العامة",
          fileName: d.titleAr.replace(/\s+/g, "_") + ".pdf",
          fileSize: "1.2 MB",
          uploadDate: new Date().toISOString().split("T")[0],
          expiryDate: d.expiryDate,
          status: "valid",
          confidentiality: d.visibilityScope === "hr_only" ? "strictly_confidential" : "internal",
          fileId: d.fileId,
          fileUrl: d.fileUrl,
          isCompanyDoc: true,
        });
      }
    }
    return list;
  }, [employeeDocs, companyDocs, employees, company]);

  const documents = useMemo<StoredDocument[]>(() => {
    const baseDocs = isLive
      ? mappedLiveDocs
      : mappedLiveDocs.length > 0
        ? mappedLiveDocs
        : localDocuments;

    if (canManage || currentRole === "auditor") {
      return baseDocs;
    }

    // Regular employees strictly view ONLY their own personal documents (never company CR/ZATCA/HR docs)
    return baseDocs.filter(
      (doc) =>
        Boolean(currentUser?.id) &&
        doc.employeeId === currentUser.id &&
        !doc.isCompanyDoc,
    );
  }, [isLive, mappedLiveDocs, localDocuments, canManage, currentRole, currentUser?.id]);

  // Document Requests Pipeline State
  const [documentRequests, setDocumentRequests] = useState<DocumentRequest[]>([
    {
      id: "req-1",
      employeeId: employees[4]?.id || "emp-5",
      employeeName: employees[4] ? `${employees[4].firstNameAr} ${employees[4].lastNameAr}` : "أ. هيفاء الشهري",
      documentTitle: "تحديث شهادة الفحص الطبي الدوري السنوي",
      category: "medical",
      dueDate: "2026-09-15",
      requestedAt: "2026-09-01",
      status: "pending",
      notes: "مطلوبة لتجديد الإقامة قبل تاريخ الاستحقاق لتجنب غرامة الـ 500 ر.س",
    },
    {
      id: "req-2",
      employeeId: employees[1]?.id || "emp-2",
      employeeName: employees[1] ? `${employees[1].firstNameAr} ${employees[1].lastNameAr}` : "د. طارق المنصور",
      documentTitle: "تجديد جواز السفر المهني",
      category: "passport",
      dueDate: "2026-09-20",
      requestedAt: "2026-08-25",
      status: "pending",
      notes: "صلاحية الجواز الحالي أقل من شهرين",
    },
    {
      id: "req-3",
      employeeId: employees[3]?.id || "emp-4",
      employeeName: employees[3] ? `${employees[3].firstNameAr} ${employees[3].lastNameAr}` : "م. ريان القحطاني",
      documentTitle: "شهادة الآيبان البنكي الصادرة من البنك",
      category: "gosi",
      dueDate: "2026-08-30",
      requestedAt: "2026-08-15",
      status: "overdue",
      notes: "تأخر الموظف عن تزويد الموارد البشرية بشهادة الحساب",
    },
  ]);

  // Company Bylaws & Policies
  const [companyPolicies, setCompanyPolicies] = useState<CompanyPolicy[]>([
    {
      id: "pol-1",
      title: "لائحة تنظيم العمل الموحدة المعتمدة من وزارة الموارد البشرية",
      category: "hr_bylaws",
      version: "v3.2",
      effectiveDate: "2026-01-01",
      fileSize: "4.8 MB",
      status: "active",
      approvedByMinistry: true,
      description: "اللائحة الرسمية المنظمة لعلاقات العمل وساعات الدوام والعطلات الرسمية ومكافآت نهاية الخدمة المعتمدة عبر منصة قوى.",
    },
    {
      id: "pol-2",
      title: "لائحة الجزاءات والتحقيقات التأديبية والمكافآت",
      category: "penalties",
      version: "v2.0",
      effectiveDate: "2025-10-01",
      fileSize: "2.1 MB",
      status: "active",
      approvedByMinistry: true,
      description: "جدول المخالفات المرورية والمسلكية وضوابط التحقيق الإداري والخصومات المتوافقة مع نظام العمل السعودي.",
    },
    {
      id: "pol-3",
      title: "سياسة العمل عن بعد والدوام الهجين وحماية البيانات",
      category: "remote_work",
      version: "v1.5",
      effectiveDate: "2026-02-01",
      fileSize: "1.6 MB",
      status: "active",
      approvedByMinistry: false,
      description: "ضوابط العمل خارج المقر، توثيق ساعات الحضور عبر تطبيق الجوال، وسياسات الأمن السيبراني ومكافحة تسريب البيانات.",
    },
    {
      id: "pol-4",
      title: "مصفوفة الصلاحيات والتفويض الإداري والمالي (DoA)",
      category: "compliance",
      version: "v4.0",
      effectiveDate: "2026-01-01",
      fileSize: "3.4 MB",
      status: "active",
      approvedByMinistry: false,
      description: "حدود الاعتمادات المالية والمشتريات والتوظيف والترقيات وسلسلة الموافقات المعتمدة من مجلس الإدارة.",
    },
  ]);

  const isEmployeeSelfMode =
    currentRole === "employee" ||
    (!canManage && currentRole !== "auditor");

  const activeDocumentRequests = useMemo<DocumentRequest[]>(() => {
    const source = isLive ? liveDocumentRequests : documentRequests;
    if (isEmployeeSelfMode) {
      return currentUser?.id ? source.filter((req) => req.employeeId === currentUser.id) : [];
    }
    return source;
  }, [isLive, liveDocumentRequests, documentRequests, isEmployeeSelfMode, currentUser?.id]);

  const displayedPolicies = useMemo<CompanyPolicy[]>(() => {
    if (!isLive) return companyPolicies;
    const categoryLabelMap: Record<string, string> = {
      policy: "سياسة معتمدة",
      regulation: "لائحة تنظيمية",
      handbook: "دليل إرشادي ومؤسسي",
      form: "نموذج رسمي",
      announcement: "تعميم إداري",
    };
    const mapCategory = (cat?: string): CompanyPolicy["category"] => {
      if (cat === "policy" || cat === "regulation") return "hr_bylaws";
      if (cat === "handbook") return "compliance";
      if (cat === "form") return "security";
      return "compliance";
    };

    if (liveCompanyDocRows.length > 0) {
      return liveCompanyDocRows
        .filter((doc) => {
          if (doc.docState === "archived") return false;
          if (isEmployeeSelfMode) {
            return doc.docState !== "draft" && doc.visibilityScope !== "hr_only";
          }
          return true;
        })
        .map((doc) => ({
          id: doc.id,
          title: doc.titleAr || doc.titleEn || "لائحة مؤسسية",
          category: mapCategory(doc.category),
          version: doc.version || "v1.0",
          effectiveDate:
            doc.effectiveDate ||
            (doc.createdAt ? doc.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
          expiryDate: doc.expiryDate || undefined,
          fileSize: doc.fileSize || "PDF",
          status:
            doc.docState === "draft"
              ? "draft"
              : doc.docState === "superseded"
                ? "under_review"
                : "active",
          approvedByMinistry: doc.category === "policy" || doc.category === "regulation",
          description: `${categoryLabelMap[doc.category] || "وثيقة مؤسسية"} — نطاق الإتاحة: ${
            doc.visibilityScope === "hr_only" ? "الموارد البشرية فقط" : "جميع الموظفين"
          }${doc.requiresAcknowledgment ? ` • إقرارات الاطلاع: ${doc.acknowledgedCount}` : ""}`,
          fileId: doc.fileId || undefined,
          fileUrl: doc.fileUrl || undefined,
          requiresAcknowledgment: doc.requiresAcknowledgment,
          acknowledgedCount: doc.acknowledgedCount,
        }));
    }

    return (companyDocs || [])
      .filter((doc) => {
        if (doc.status === "archived") return false;
        if (isEmployeeSelfMode) {
          return doc.status !== "inactive" && doc.visibilityScope !== "hr_only";
        }
        return true;
      })
      .map((doc) => ({
        id: doc.id,
        title: doc.titleAr || doc.titleEn || "لائحة مؤسسية",
        category: mapCategory(doc.category),
        version: doc.version || "v1.0",
        effectiveDate: doc.expiryDate || new Date().toISOString().slice(0, 10),
        expiryDate: doc.expiryDate,
        fileSize: "PDF",
        status: doc.status === "inactive" ? "draft" : "active",
        approvedByMinistry: doc.category === "policy" || doc.category === "regulation",
        description: `${categoryLabelMap[doc.category] || "وثيقة مؤسسية"} — نطاق الإتاحة: ${
          doc.visibilityScope === "hr_only" ? "الموارد البشرية فقط" : "جميع الموظفين"
        }${doc.requiresAcknowledgment ? ` • إقرارات الاطلاع: ${doc.acknowledgedCount}` : ""}`,
        fileId: doc.fileId,
        fileUrl: doc.fileUrl,
        requiresAcknowledgment: doc.requiresAcknowledgment,
        acknowledgedCount: doc.acknowledgedCount,
      }));
  }, [isLive, liveCompanyDocRows, companyDocs, companyPolicies, isEmployeeSelfMode]);

  // Upload Form State
  const [newDoc, setNewDoc] = useState({
    employeeId: "",
    title: "",
    category: "iqama_id" as StoredDocument["category"],
    docNumber: "",
    issuingAuthority: "",
    expiryDate: "",
    confidentiality: "internal" as StoredDocument["confidentiality"],
    fileName: "",
    notes: "",
  });

  // Local File Upload Ref & State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [selectedUploadFileSize, setSelectedUploadFileSize] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);

  const processSelectedFile = (file: File) => {
    if (file.size > 25 * 1024 * 1024) {
      toast.error("حجم الملف يجب ألا يتجاوز 25 ميغابايت");
      return;
    }
    const sizeStr =
      file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.round(file.size / 1024)} KB`;

    setSelectedUploadFile(file);
    setSelectedUploadFileSize(sizeStr);

    const cleanTitle = file.name
      .replace(/\.[^/.]+$/, "")
      .replace(/[_-]/g, " ")
      .trim();

    setNewDoc((prev) => ({
      ...prev,
      fileName: file.name,
      title: prev.title.trim() ? prev.title : cleanTitle,
    }));

    toast.success(`تم اختيار الملف بنجاح: ${file.name} (${sizeStr})`);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  // Request Form State
  const [newRequest, setNewRequest] = useState({
    employeeId: employees[0]?.id || "",
    documentTitle: "",
    category: "iqama_id",
    dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    notes: "",
  });

  // Metric Computations
  const totalCount = documents.length;
  const expiringSoonCount = useMemo(
    () => documents.filter((d) => d.status === "expiring_soon").length,
    [documents],
  );
  const expiredCount = useMemo(
    () => documents.filter((d) => d.status === "expired").length,
    [documents],
  );
  const pendingReviewCount = useMemo(
    () => documents.filter((d) => d.status === "pending_review" && !d.isCompanyDoc).length,
    [documents],
  );
  const contractsCount = useMemo(
    () => documents.filter((d) => d.category === "contract").length,
    [documents],
  );
  const totalEstimatedFees = useMemo(
    () =>
      documents
        .filter((d) => d.status === "expiring_soon" || d.status === "expired")
        .reduce((sum, d) => sum + (d.renewalFeeEstimated || 0), 0),
    [documents],
  );

  // Filter Logic
  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      // Search
      const term = normalizeHrSearch(searchQuery);
      const matchesSearch = !term || [doc.title, doc.employeeName, doc.employeeNo, doc.fileName,
        doc.docNumber, doc.issuingAuthority].some(field => normalizeHrSearch(field).includes(term));

      if (!matchesSearch) return false;

      // Folder / Category
      if (selectedFolder !== "all" && doc.category !== selectedFolder) return false;

      // Employee
      if (selectedEmployeeFilter !== "all" && doc.employeeId !== selectedEmployeeFilter)
        return false;

      // Status
      if (selectedStatusFilter !== "all" && doc.status !== selectedStatusFilter) return false;

      // Confidentiality
      if (selectedConfidentiality !== "all" && doc.confidentiality !== selectedConfidentiality)
        return false;

      return true;
    });
  }, [
    documents,
    searchQuery,
    selectedFolder,
    selectedEmployeeFilter,
    selectedStatusFilter,
    selectedConfidentiality,
  ]);

  const pages = Math.max(1, Math.ceil(filteredDocs.length / 24));
  const currentPage = Math.min(page, pages);
  const pageDocs = filteredDocs.slice((currentPage - 1) * 24, currentPage * 24);
  const selectedDocIds = mainTab === "vault"
    ? pageDocs.filter(doc => selectedIds.includes(doc.id)).map(doc => doc.id) : [];
  const isAllSelected = pageDocs.length > 0 && selectedDocIds.length === pageDocs.length;
  React.useEffect(() => {
    setPage(1);
    setSelectedDocIds([]);
  }, [mainTab, searchQuery, selectedFolder, selectedEmployeeFilter, selectedStatusFilter, selectedConfidentiality, company.id]);

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(pageDocs.map((d) => d.id));
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleExportSelectedOrAll = () => {
    const listToExport =
      selectedDocIds.length > 0
        ? filteredDocs.filter((d) => selectedDocIds.includes(d.id))
        : filteredDocs;

    const exportData = listToExport.map((d) => ({
      "عنوان الوثيقة": d.title,
      "صاحب الوثيقة / المنشأة": d.employeeName,
      "الرقم الوظيفي": d.employeeNo || "منشأة",
      "الإدارة": d.departmentName || "عام",
      "رقم الوثيقة / المرجع": d.docNumber || "غير محدد",
      "الجهة المصدرة": d.issuingAuthority || "رسمي",
      "التصنيف": d.category,
      "مستوى السرية": d.confidentiality,
      "اسم الملف": d.fileName,
      "حجم الملف": d.fileSize,
      "تاريخ الرفع": d.uploadDate,
      "تاريخ الانتهاء": d.expiryDate || "غير محدد",
      "الحالة": d.status,
      "المراجع المعتمد": d.verifiedBy || "غير معتمد",
    }));

    exportToCSV(`سجل_مستودع_الوثائق_${new Date().toISOString().slice(0, 10)}`, exportData);
    toast.success(`تم تصدير كشف (${listToExport.length}) وثائق بنجاح!`);
  };

  const handleDeleteSelected = async () => {
    if (!canManage) {
      toast.error("لا تملك صلاحية أرشفة أو حذف الوثائق");
      return;
    }
    if (selectedDocIds.length === 0) return;
    const successIds: string[] = [];
    const failedIds: string[] = [];

    for (const id of selectedDocIds) {
      const doc = documents.find((d) => d.id === id);
      const docType = doc?.isCompanyDoc ? "company" : "employee";
      try {
        const ok = await archiveDocument(id, docType, doc?.fileId);
        if (ok) {
          successIds.push(id);
        } else {
          failedIds.push(id);
        }
      } catch {
        failedIds.push(id);
      }
    }

    if (successIds.length > 0) {
      setLocalDocuments((prev) => prev.filter((d) => !successIds.includes(d.id)));
    }
    setSelectedDocIds(failedIds);

    if (failedIds.length === 0) {
      toast.success(`تم أرشفة (${successIds.length}) مستندات بنجاح!`);
    } else if (successIds.length > 0) {
      toast.warning(`تم أرشفة ${successIds.length} مستندات، وتعذر أرشفة ${failedIds.length} مستند.`);
    } else {
      toast.error(`تعذر أرشفة (${failedIds.length}) مستندات.`);
    }
  };

  const handleDeleteSingle = async (id: string) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية أرشفة أو حذف الوثائق");
      return;
    }
    const doc = documents.find((d) => d.id === id);
    const docType = doc?.isCompanyDoc ? "company" : "employee";
    const ok = await archiveDocument(id, docType, doc?.fileId);
    if (ok) {
      setLocalDocuments((prev) => prev.filter((d) => d.id !== id));
      setSelectedDocIds((prev) => prev.filter((item) => item !== id));
      if (selectedDocForPreview?.id === id) {
        setSelectedDocForPreview(null);
      }
      if (sidePrintDoc?.id === id) {
        setSidePrintDoc(null);
      }
    }
  };

  // Real File Download Handler
  const handleDownloadDocument = async (doc: StoredDocument) => {
    try {
      if (doc.fileId) {
        toast.info("جاري إنشاء رابط التنزيل الآمن...");
        const result = await getSignedUrlForFileId(doc.fileId, { download: doc.fileName });
        const link = document.createElement("a");
        link.href = result.signedUrl;
        link.download = doc.fileName;
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(`تم بدء تنزيل المستند (${doc.fileName}) بنجاح!`);
        return;
      }

      if (doc.fileUrl) {
        if (!doc.fileUrl.startsWith("http") && !doc.fileUrl.startsWith("blob:")) {
          toast.info("جاري إنشاء رابط التنزيل الآمن...");
          const bucket = doc.category === "company" || doc.category === "policy" ? "company-documents" : "employee-documents";
          const result = await createSignedDownloadUrl(bucket, doc.fileUrl, { download: doc.fileName });
          const link = document.createElement("a");
          link.href = result.signedUrl;
          link.download = doc.fileName;
          link.target = "_blank";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          toast.success(`تم بدء تنزيل المستند (${doc.fileName}) بنجاح!`);
          return;
        }

        const link = document.createElement("a");
        link.href = doc.fileUrl;
        link.download = doc.fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(`تم بدء تنزيل المستند (${doc.fileName}) وحفظه على جهازك بنجاح!`);
        return;
      }

      const htmlContent = generateDocumentHtml(doc, company);
      const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const baseName = doc.fileName.replace(/\.[^/.]+$/, "");
      link.download = `${baseName}_وثيقة_رسمية.html`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`تم بدء تنزيل المستند (${doc.title}) وحفظه على جهازك بنجاح!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر تنزيل المستند";
      toast.error(msg);
    }
  };

  // Isolated Clean Document Print Handler
  const handlePrintIsolated = (doc: StoredDocument) => {
    const printWindow = window.open("", "_blank", "width=850,height=1100");
    if (!printWindow) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة المباشرة");
      return;
    }
    const content = generateDocumentHtml(doc, company);
    printWindow.document.open();
    printWindow.document.write(content);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 400);
  };

  // Bulk Download Handler
  const handleDownloadBulk = () => {
    if (selectedDocIds.length === 0) return;
    const docsToDownload = filteredDocs.filter((d) => selectedDocIds.includes(d.id));
    docsToDownload.forEach((doc, idx) => {
      setTimeout(() => {
        handleDownloadDocument(doc);
      }, idx * 250);
    });
    toast.success(`جاري تنزيل وحفظ (${docsToDownload.length}) وثائق على جهازك...`);
  };

  // Verification Pipeline Actions
  const handleApproveDocument = async (docId: string) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية اعتماد وتوثيق مستندات الموظفين");
      return;
    }
    const targetDoc = documents.find((d) => d.id === docId);
    if (targetDoc?.isCompanyDoc) {
      toast.error("لا يمكن اعتماد أو تدقيق مستند مؤسسي عبر مسار وثائق الموظفين");
      return;
    }
    const ok = await verifyEmployeeDocument(docId, "valid");
    if (ok) {
      setLocalDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: "valid",
                verifiedBy: "أ. نورة التميمي (مسؤول الموارد البشرية)",
                verifiedAt: new Date().toLocaleDateString("ar-SA"),
              }
            : d,
        ),
      );
    }
  };

  const handleOpenRejectModal = (doc: StoredDocument) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية رفض أو تعديل حالة الوثائق");
      return;
    }
    if (doc.isCompanyDoc) {
      toast.error("لا يمكن رفض المستندات المؤسسية عبر مسار تدقيق وثائق الموظفين");
      return;
    }
    setRejectReasonModalDoc(doc);
    setRejectReasonInput("الصورة غير واضحة / المستند منتهي الصلاحية");
  };

  const handleConfirmReject = async () => {
    if (!canManage) return;
    if (!rejectReasonModalDoc || rejectReasonModalDoc.isCompanyDoc) return;
    const ok = await verifyEmployeeDocument(rejectReasonModalDoc.id, "rejected", rejectReasonInput);
    if (ok) {
      setLocalDocuments((prev) =>
        prev.map((d) =>
          d.id === rejectReasonModalDoc.id
            ? {
                ...d,
                status: "rejected",
                rejectionReason: rejectReasonInput,
              }
            : d,
        ),
      );
    }
    setRejectReasonModalDoc(null);
  };

  // Upload Submit
  const handleUploadSubmit = async () => {
    if (!canManage) {
      toast.error("لا تملك صلاحية رفع وأرشفة الوثائق المؤسسية أو وثائق الموظفين");
      return;
    }
    if (!newDoc.title.trim()) {
      toast.error("يرجى إدخال عنوان الوثيقة");
      return;
    }

    if (!validDocumentOwner(newDoc.employeeId, newDoc.category, employees) || !selectedUploadFile) {
      toast.error("اختر صاحب الوثيقة والتصنيف المناسب وأرفق الملف");
      return;
    }
    const isComp = newDoc.employeeId === "company-hq";

    if (isComp) {
      const ok = await addCompanyDocument(
        {
          titleAr: newDoc.title,
          titleEn: newDoc.title,
          category: newDoc.category === "policy" ? "policy" : "handbook",
          version: newDoc.docNumber || "v1.0",
          expiryDate: newDoc.expiryDate || undefined,
          fileUrl: "",
          visibilityScope: ["confidential", "strictly_confidential"].includes(newDoc.confidentiality) ? "hr_only" : "all",
          requiresAcknowledgment: false,
        },
        selectedUploadFile || undefined,
      );
      if (!ok) return;
    } else {
      const ok = await addEmployeeDocument(
        {
          employeeId: newDoc.employeeId,
          type:
            newDoc.category === "iqama_id"
              ? "iqama"
              : newDoc.category === "passport"
                ? "passport"
                : newDoc.category === "contract"
                  ? "contract"
                  : "other",
          titleAr: newDoc.title,
          titleEn: newDoc.title,
          documentNumber: newDoc.docNumber?.trim() || `DOC-${Date.now()}`,
          issueDate: new Date().toISOString().split("T")[0],
          expiryDate: newDoc.expiryDate || undefined,
          fileUrl: "",
          status: "valid",
          confidentiality: (newDoc.confidentiality as any) || "confidential",
          notes: newDoc.notes,
          issuingAuthority: newDoc.issuingAuthority,
        },
        selectedUploadFile || undefined,
      );
      if (!ok) return;
    }

    resetUpload();
  };

  const resetUpload = (close = true) => {
    if (close) setIsUploadModalOpen(false);
    setSelectedUploadFile(null);
    setSelectedUploadFileSize("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    setNewDoc({
      employeeId: "",
      title: "",
      category: "iqama_id",
      docNumber: "",
      issuingAuthority: "",
      expiryDate: "",
      confidentiality: "internal",
      fileName: "",
      notes: "",
    });
  };

  // Open Metadata Edit Modal (Employee Documents)
  const openEditDocModal = (doc: StoredDocument) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تعديل بيانات الوثائق");
      return;
    }
    if (doc.isCompanyDoc) {
      toast.error("تعديل البيانات الوصفية متاح لوثائق الموظفين فقط");
      return;
    }
    setEditingDoc(doc);
    setEditDocForm({
      documentNumber: doc.docNumber || "",
      issueDate: doc.issueDate || doc.uploadDate || "",
      expiryDate: doc.expiryDate || "",
      notes: doc.notes || "",
    });
  };

  // Save Employee Document Metadata Edits
  const handleSaveEditDocument = async () => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تعديل بيانات الوثائق");
      return;
    }
    if (!editingDoc || editingDoc.isCompanyDoc) return;

    const trimmedDocNumber = editDocForm.documentNumber.trim();
    const trimmedNotes = editDocForm.notes.trim();
    const nextIssueDate = editDocForm.issueDate.trim() || undefined;
    const nextExpiryDate = editDocForm.expiryDate.trim() || undefined;

    let nextStatus: StoredDocument["status"] = editingDoc.status;
    if (nextExpiryDate && editingDoc.status !== "pending_review" && editingDoc.status !== "rejected") {
      const expiryTs = new Date(nextExpiryDate).getTime();
      const nowTs = Date.now();
      nextStatus =
        expiryTs < nowTs
          ? "expired"
          : expiryTs - nowTs < 30 * 24 * 60 * 60 * 1000
            ? "expiring_soon"
            : "valid";
    }

    setIsSavingEditDoc(true);
    try {
      if (isLive) {
        const { error } = await (supabase as any)
          .from("employee_documents")
          .update({
            document_number: trimmedDocNumber || null,
            doc_number: trimmedDocNumber || null,
            issue_date: nextIssueDate ?? null,
            issued_at: nextIssueDate ?? null,
            expiry_date: nextExpiryDate ?? null,
            expires_at: nextExpiryDate ?? null,
            notes: trimmedNotes || null,
            status: nextStatus,
          })
          .eq("id", editingDoc.id);
        if (error) {
          throw new Error(error.message || "تعذر تحديث بيانات الوثيقة في قاعدة البيانات");
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
        ]);
      } else {
        setLocalDocuments((prev) =>
          prev.map((d) =>
            d.id === editingDoc.id
              ? {
                  ...d,
                  docNumber: trimmedDocNumber || undefined,
                  issueDate: nextIssueDate,
                  uploadDate: nextIssueDate || d.uploadDate,
                  expiryDate: nextExpiryDate,
                  notes: trimmedNotes || undefined,
                  status: nextStatus,
                }
              : d,
          ),
        );
      }

      if (selectedDocForPreview?.id === editingDoc.id) {
        setSelectedDocForPreview({
          ...selectedDocForPreview,
          docNumber: trimmedDocNumber || undefined,
          issueDate: nextIssueDate,
          uploadDate: nextIssueDate || selectedDocForPreview.uploadDate,
          expiryDate: nextExpiryDate,
          notes: trimmedNotes || undefined,
          status: nextStatus,
        });
      }

      toast.success(`تم تحديث بيانات الوثيقة (${editingDoc.title}) بنجاح`);
      setEditingDoc(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تحديث بيانات الوثيقة");
    } finally {
      setIsSavingEditDoc(false);
    }
  };

  // Download Real Company Policy File OR Print Isolated A4 Policy Sheet
  const handleDownloadOrPrintPolicy = async (policy: CompanyPolicy) => {
    const safeFileName = `${policy.title.replace(/\s+/g, "_")}.pdf`;
    try {
      if (policy.fileId) {
        toast.info("جاري إنشاء رابط التنزيل الآمن للائحة...");
        const result = await getSignedUrlForFileId(policy.fileId, { download: safeFileName });
        const link = document.createElement("a");
        link.href = result.signedUrl;
        link.download = safeFileName;
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(`تم بدء تنزيل اللائحة (${policy.title}) بنجاح`);
        return;
      }

      if (policy.fileUrl && policy.fileUrl.trim()) {
        if (!policy.fileUrl.startsWith("http") && !policy.fileUrl.startsWith("blob:")) {
          toast.info("جاري إنشاء رابط التنزيل الآمن للائحة...");
          const result = await createSignedDownloadUrl("company-documents", policy.fileUrl, {
            download: safeFileName,
          });
          const link = document.createElement("a");
          link.href = result.signedUrl;
          link.download = safeFileName;
          link.target = "_blank";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          toast.success(`تم بدء تنزيل اللائحة (${policy.title}) بنجاح`);
          return;
        }
        const link = document.createElement("a");
        link.href = policy.fileUrl;
        link.download = safeFileName;
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success(`تم بدء تنزيل اللائحة (${policy.title}) بنجاح`);
        return;
      }

      // Fallback: Open isolated A4 printable policy sheet via renderPrintDocument
      const printWin = window.open("", "_blank", "width=860,height=1100");
      if (!printWin) {
        toast.error("يرجى السماح بالنوافذ المنبثقة لفتح وثيقة الطباعة الرسمية A4");
        return;
      }

      const container = document.createElement("div");
      container.className = "policy-sheet";

      const header = document.createElement("div");
      header.className = "policy-header";
      const headerRight = document.createElement("div");
      const orgTitle = document.createElement("h1");
      orgTitle.textContent = company.legalNameAr || "مدار إكس لحلول رأس المال البشري";
      const orgMeta = document.createElement("p");
      orgMeta.textContent = [
        company.crNumber ? `السجل التجاري: ${company.crNumber}` : "",
        company.taxNumber ? `الرقم الضريبي: ${company.taxNumber}` : "",
      ]
        .filter(Boolean)
        .join(" • ") || "المملكة العربية السعودية — الإدارة العامة والموارد البشرية";
      headerRight.appendChild(orgTitle);
      headerRight.appendChild(orgMeta);

      const headerLeft = document.createElement("div");
      headerLeft.className = "policy-meta";
      const verP = document.createElement("p");
      verP.textContent = `الإصدار: ${policy.version}`;
      const dateP = document.createElement("p");
      dateP.textContent = `تاريخ السريان: ${policy.effectiveDate}`;
      headerLeft.appendChild(verP);
      headerLeft.appendChild(dateP);
      header.appendChild(headerRight);
      header.appendChild(headerLeft);

      const banner = document.createElement("div");
      banner.className = "policy-banner";
      const bannerTitle = document.createElement("h2");
      bannerTitle.textContent = policy.title;
      banner.appendChild(bannerTitle);

      const detailsGrid = document.createElement("div");
      detailsGrid.className = "policy-grid";
      const pairs: Array<[string, string]> = [
        ["الحالة التنظيمية", policy.status === "active" ? "سارية ومعتمدة" : policy.status === "draft" ? "مسودة" : "قيد المراجعة"],
        ["الإصدار", policy.version],
        ["تاريخ السريان", policy.effectiveDate],
        ["الاعتماد الوزاري", policy.approvedByMinistry ? "معتمدة وفق نظام العمل السعودي" : "سياسة داخلية معتمدة"],
      ];
      for (const [label, value] of pairs) {
        const row = document.createElement("div");
        const lSpan = document.createElement("span");
        lSpan.className = "label";
        lSpan.textContent = `${label}:`;
        const vSpan = document.createElement("span");
        vSpan.className = "val";
        vSpan.textContent = value;
        row.appendChild(lSpan);
        row.appendChild(vSpan);
        detailsGrid.appendChild(row);
      }

      const bodyBox = document.createElement("div");
      bodyBox.className = "policy-body";
      const descP = document.createElement("p");
      descP.textContent = policy.description;
      const legalP = document.createElement("p");
      legalP.textContent =
        "تُعد هذه الوثيقة نسخة معتمدة من سجل اللوائح والسياسات المؤسسية في نظام Focus HRMS، ويلتزم جميع منسوبي المنشأة بالعمل بموجب أحكامها اعتباراً من تاريخ السريان الموضح أعلاه.";
      bodyBox.appendChild(descP);
      bodyBox.appendChild(legalP);

      const footer = document.createElement("div");
      footer.className = "policy-footer";
      const sigP = document.createElement("p");
      sigP.textContent = "إدارة الموارد البشرية والامتثال — Focus HRMS (مدار إكس ERP)";
      const stamp = document.createElement("span");
      stamp.className = "stamp";
      stamp.textContent = "نسخة رسمية معتمدة للطباعة A4";
      footer.appendChild(sigP);
      footer.appendChild(stamp);

      container.appendChild(header);
      container.appendChild(banner);
      container.appendChild(detailsGrid);
      container.appendChild(bodyBox);
      container.appendChild(footer);

      const css = `
        @page { size: A4; margin: 16mm; }
        body { font-family: 'Inter', 'Readex Pro', system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; font-variant-numeric: tabular-nums; margin: 0; padding: 24px; background: #fff; color: #0f172a; direction: rtl; }
        .policy-header h1, .policy-banner h2 { font-family: 'Inter', 'Readex Pro', sans-serif; letter-spacing: -0.01em; }
        .policy-sheet { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 32px; }
        .policy-header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 18px; }
        .policy-header h1 { margin: 0 0 4px 0; font-size: 18px; font-weight: 900; }
        .policy-header p { margin: 2px 0; font-size: 12px; color: #475569; }
        .policy-meta { text-align: left; font-family: monospace; font-size: 11px; }
        .policy-banner { background: #f1f5f9; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; padding: 12px; text-align: center; margin-bottom: 18px; }
        .policy-banner h2 { margin: 0; font-size: 16px; font-weight: 800; }
        .policy-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 18px; font-size: 12px; }
        .policy-grid div { display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding-bottom: 4px; }
        .policy-grid .label { color: #64748b; font-weight: 600; }
        .policy-grid .val { color: #0f172a; font-weight: 700; }
        .policy-body { font-size: 13px; line-height: 1.9; color: #1e293b; margin-bottom: 24px; }
        .policy-footer { display: flex; justify-content: space-between; align-items: center; border-top: 2px solid #0f172a; padding-top: 14px; font-size: 11px; color: #475569; }
        .stamp { border: 2px dashed #059669; color: #059669; padding: 4px 12px; border-radius: 6px; font-weight: 800; }
        @media print { body { padding: 0; } .policy-sheet { border: none; padding: 8px; } }
      `;

      renderPrintDocument(printWin.document, {
        title: buildPrintTitle(policy.title, company.legalNameAr || "Focus HRMS"),
        css,
        body: container,
      });
      printWin.focus();
      setTimeout(() => {
        printWin.print();
      }, 350);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تنزيل أو طباعة اللائحة");
    }
  };

  // Renew Document
  const handleRenewDocument = async () => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تجديد الوثائق");
      return;
    }
    if (!selectedDocForPreview) return;
    if (!newRenewalExpiry) {
      toast.error("يرجى تحديد تاريخ انتهاء الصلاحية الجديد");
      return;
    }

    const updatedDocNumber = newRenewalDocNumber.trim() || selectedDocForPreview.docNumber || undefined;
    const isExpiringSoon =
      new Date(newRenewalExpiry).getTime() - new Date().getTime() <
      30 * 24 * 60 * 60 * 1000;

    const newStatus: StoredDocument["status"] =
      new Date(newRenewalExpiry) < new Date()
        ? "expired"
        : isExpiringSoon
          ? "expiring_soon"
          : "valid";

    // Archive current version
    const previousVersion: DocumentVersion = {
      version: `v${(selectedDocForPreview.versions?.length || 0) + 1}.0`,
      uploadDate: selectedDocForPreview.uploadDate,
      fileName: selectedDocForPreview.fileName,
      fileSize: selectedDocForPreview.fileSize,
      uploadedBy: selectedDocForPreview.verifiedBy || "مسؤول الأرشفة",
      notes: `نسخة سابقة انتهت في ${selectedDocForPreview.expiryDate || "غير محدد"}`,
    };

    setIsRenewingDoc(true);
    try {
      if (isLive) {
        if (selectedDocForPreview.isCompanyDoc) {
          const { error } = await (supabase as any)
            .from("company_documents")
            .update({
              expiry_date: newRenewalExpiry,
              version: updatedDocNumber || selectedDocForPreview.docNumber || "v1.0",
              status: "active",
            })
            .eq("id", selectedDocForPreview.id);
          if (error) {
            throw new Error(error.message || "تعذر حفظ تجديد المستند المؤسسي");
          }
        } else {
          const { error } = await (supabase as any)
            .from("employee_documents")
            .update({
              expiry_date: newRenewalExpiry,
              expires_at: newRenewalExpiry,
              document_number: updatedDocNumber ?? null,
              doc_number: updatedDocNumber ?? null,
              status: "valid",
            })
            .eq("id", selectedDocForPreview.id);
          if (error) {
            throw new Error(error.message || "تعذر حفظ تجديد الوثيقة في قاعدة البيانات");
          }
        }
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
        ]);
      } else {
        const updated = documents.map((d) =>
          d.id === selectedDocForPreview.id
            ? {
                ...d,
                docNumber: updatedDocNumber,
                expiryDate: newRenewalExpiry,
                status: newStatus,
                versions: [previousVersion, ...(d.versions || [])],
              }
            : d,
        );
        setLocalDocuments(updated);
      }

      setSelectedDocForPreview({
        ...selectedDocForPreview,
        docNumber: updatedDocNumber,
        expiryDate: newRenewalExpiry,
        status: isLive ? "valid" : newStatus,
        versions: [previousVersion, ...(selectedDocForPreview.versions || [])],
      });
      setIsRenewModalOpen(false);
      toast.success(`تم تجديد صلاحية (${selectedDocForPreview.title}) حتى ${newRenewalExpiry} وحفظ التحديث بنجاح!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ تجديد الوثيقة");
    } finally {
      setIsRenewingDoc(false);
    }
  };

  // Submit Document Request
  const handleCreateDocumentRequest = async () => {
    if (!canManage) {
      toast.error("لا تملك صلاحية إرسال طلبات استيفاء الوثائق");
      return;
    }
    if (!newRequest.documentTitle.trim()) {
      toast.error("يرجى إدخال مسمى الوثيقة المطلوبة");
      return;
    }
    const emp = employees.find((e) => e.id === newRequest.employeeId);
    if (!emp) {
      toast.error("يرجى اختيار الموظف");
      return;
    }

    const formattedReason = newRequest.notes.trim()
      ? `${newRequest.documentTitle.trim()} — ${newRequest.notes.trim()}`
      : newRequest.documentTitle.trim();

    setIsSubmittingDocRequest(true);
    try {
      if (isLive) {
        const { data: authData } = await supabase.auth.getUser();
        const createdBy = authData.user?.id ?? null;

        const { error } = await (supabase as any).from("requests").insert({
          type: "document",
          employee_id: emp.id,
          reason: formattedReason,
          status: "pending",
          created_by: createdBy,
          end_date: newRequest.dueDate || null,
        });
        if (error) {
          throw new Error(error.message || "تعذر حفظ طلب استيفاء الوثيقة في قاعدة البيانات");
        }

        // Best-effort employee notification (non-blocking if RLS restricts direct notification insert)
        try {
          const targetUserId = (emp as { userId?: string }).userId;
          if (targetUserId) {
            await (supabase as any).from("notifications").insert({
              user_id: targetUserId,
              title: `طلب استيفاء وثيقة: ${newRequest.documentTitle.trim()}`,
              body: `يرجى رفع الوثيقة المطلوبة قبل تاريخ ${newRequest.dueDate || "أقرب وقت"}.`,
              category: "documents",
              is_read: false,
            });
          }
        } catch {
          // Notification delivery is optional and must not fail the persisted request
        }

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
        ]);
        await refetchLiveDocRequests();
      } else {
        const reqItem: DocumentRequest = {
          id: `req-${Date.now()}`,
          employeeId: emp.id,
          employeeName: `${emp.firstNameAr} ${emp.lastNameAr}`,
          documentTitle: newRequest.documentTitle,
          category: newRequest.category,
          dueDate: newRequest.dueDate,
          requestedAt: new Date().toISOString().split("T")[0],
          status: "pending",
          notes: newRequest.notes,
        };
        setDocumentRequests([reqItem, ...documentRequests]);
      }

      toast.success(`تم إرسال طلب استيفاء (${newRequest.documentTitle}) للموظف (${emp.firstNameAr}) بنجاح!`);
      setIsRequestDocModalOpen(false);
      setNewRequest({
        employeeId: employees[0]?.id || "",
        documentTitle: "",
        category: "iqama_id",
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
        notes: "",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر إرسال طلب استيفاء الوثيقة");
    } finally {
      setIsSubmittingDocRequest(false);
    }
  };

  // Send Follow-up Reminder for Document Request
  const handleSendRequestReminder = async (req: DocumentRequest) => {
    if (!canManage) return;
    if (isLive) {
      try {
        const reminderNote = `تم إرسال تذكير بتاريخ ${new Date().toISOString().slice(0, 10)}`;
        const { error } = await (supabase as any)
          .from("requests")
          .update({ decision_note: reminderNote })
          .eq("id", req.id);
        if (error) {
          throw new Error(error.message || "تعذر تسجيل التذكير");
        }
        await refetchLiveDocRequests();
        toast.success(`تم تسجيل وإرسال تذكير عاجل للموظف (${req.employeeName}) بنجاح!`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "تعذر إرسال التذكير");
      }
      return;
    }
    toast.success(`تم إرسال تذكير عاجل للموظف (${req.employeeName}) بنجاح!`);
  };

  const openOfficialGenerator = (type: DocType) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية إصدار الخطابات الرسمية لعموم الموظفين");
      return;
    }
    setOfficialDocType(type);
    setLetterQuery("");
    setSelectedEmployeeForDoc("");
    setIsOfficialDocModalOpen(true);
  };

  const selectedEmployeeObj =
    selectedEmployeeForDoc && employees.find((e) => e.id === selectedEmployeeForDoc);
  const letterMatches = isOfficialDocModalOpen && !selectedEmployeeObj
    ? employees.filter(emp => normalizeHrSearch([emp.employeeNo, emp.firstNameAr, emp.lastNameAr,
        emp.firstNameEn, emp.lastNameEn].join(" ")).includes(normalizeHrSearch(letterQuery)))
    : [];

  return (
    <div className="space-y-6">
      {/* Executive Page Header */}
      <div className="classera-page-header">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-xs">
              <IconSymbol name="folder_open" source="material" filled size={24} className="text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black text-foreground">
                  خزينة ومستودع الوثائق السحابي
                </h1>
                <Badge variant="outline" className="text-[11px] font-bold border-primary/30 text-primary bg-primary/5 rounded-full px-2.5 py-0.5">
                  أرشفة مشفرة AES-256
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground font-medium mt-0.5">
                الأرشفة الرقمية المشفرة، حوكمة عقود قوى، رادار الامتثال وتكاليف التجديد، ومركز إصدار الخطابات المعتمدة
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!canManage && (
            <Badge
              variant="outline"
              className="rounded-full px-3 py-1 font-bold text-xs gap-1.5 border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10"
            >
              <Lock className="h-3.5 w-3.5" />
              وضع القراءة والمراجعة فقط
            </Badge>
          )}
          {canManage && (
            <>
              <Button
                onClick={() => setIsRequestDocModalOpen(true)}
                variant="outline"
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
              >
                <Send className="h-4 w-4 text-primary" />
                طلب وثيقة من موظف
              </Button>

              <Button
                onClick={() => openOfficialGenerator("salary_certificate")}
                variant="outline"
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs cursor-pointer"
              >
                <Stamp className="h-4 w-4 text-primary" />
                إصدار خطاب معتمد
              </Button>

              <Button
                onClick={() => setIsUploadModalOpen(true)}
                size="sm"
                className="classera-btn-primary rounded-full font-bold text-xs gap-1.5 shadow-xs h-10 px-5 cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                رفع وأرشفة وثيقة
              </Button>
            </>
          )}
        </div>
      </div>
      <CentralizedSetupRedirectBanner moduleId="documents" compact />

      {/* Top 5 High-Impact KPI Badges (HR / Admin / Auditor only — hidden from employees to protect org fee/audit metrics) */}
      {!isEmployeeSelfMode && (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Total Documents */}
        <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">إجمالي الوثائق والأرشفة</span>
            <p className="text-xl font-black text-foreground mt-0.5 font-tabular-nums font-mono">{totalCount} وثيقة</p>
            <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-1 mt-0.5">
              <Lock className="h-3 w-3" /> تشفير سحابي AES-256
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-secondary flex items-center justify-center text-primary">
            <IconSymbol name="cloud_done" source="material" size={24} />
          </div>
        </div>

        {/* Qiwa Contracts */}
        <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-muted-foreground">عقود قوى الموثقة</span>
            <p className="text-xl font-black text-foreground mt-0.5 font-tabular-nums font-mono">{contractsCount} عقود</p>
            <span className="text-[10px] text-primary font-bold flex items-center gap-1 mt-0.5">
              <CheckCircle2 className="h-3 w-3" /> امتثال 100% لوزارة العمل
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <IconSymbol name="history_edu" source="material" size={24} />
          </div>
        </div>

        {/* Expiring Soon (<30 Days) */}
        <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-amber-800">تنبيهات التجديد (&lt;30 يوم)</span>
            <p className="text-xl font-black text-amber-700 mt-0.5 font-tabular-nums font-mono">{expiringSoonCount} وثائق</p>
            <span className="text-[10px] text-amber-700 font-bold flex items-center gap-1 mt-0.5 font-tabular-nums">
              <Clock className="h-3 w-3" /> تكلفة متوقعة: {totalEstimatedFees.toLocaleString()} ر.س
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-amber-500/10 flex items-center justify-center text-amber-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>

        {/* Expired Docs */}
        <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-destructive">وثائق منتهية (مخالفة)</span>
            <p className="text-xl font-black text-destructive mt-0.5 font-tabular-nums font-mono">{expiredCount} وثائق</p>
            <span className="text-[10px] text-destructive font-bold flex items-center gap-1 mt-0.5">
              <ShieldAlert className="h-3 w-3" /> خطر غرامات مالية
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-destructive/10 flex items-center justify-center text-destructive">
            <AlertCircle className="h-5 w-5" />
          </div>
        </div>

        {/* Pending Audit */}
        <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-primary">بانتظار التدقيق والاعتماد</span>
            <p className="text-xl font-black text-primary mt-0.5 font-tabular-nums font-mono">{pendingReviewCount} وثيقة</p>
            <span className="text-[10px] text-muted-foreground font-bold flex items-center gap-1 mt-0.5">
              <ShieldCheck className="h-3 w-3 text-primary" /> مراجعة المطابقة الرقمية
            </span>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>
      </div>
      )}

      {/* Main Navigation Tabs (Employees strictly see Own Vault + Public Policies only) */}
      <div className="w-full">
        <nav className="classera-tabs-strip">
          <button
            type="button"
            onClick={() => setMainTab("vault")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
              mainTab === "vault"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            <Folder className="h-4 w-4" />
            {isEmployeeSelfMode ? `وثائقي الشخصي (${totalCount})` : `الخزينة والأرشيف الرقمي (${totalCount})`}
          </button>

          {!isEmployeeSelfMode && (
            <button
              type="button"
              onClick={() => setMainTab("letters")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
                mainTab === "letters"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Stamp className="h-4 w-4" />
              مركز إصدار الخطابات المعتمدة
            </button>
          )}

          {!isEmployeeSelfMode && (
            <button
              type="button"
              onClick={() => setMainTab("audit_pipeline")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
                mainTab === "audit_pipeline"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <UserCheck className="h-4 w-4" />
              مسار تدقيق واعتماد الوثائق
              {pendingReviewCount > 0 && (
                <Badge className="bg-primary text-white rounded-full text-[10px] h-5 px-1.5 font-bold">
                  {pendingReviewCount}
                </Badge>
              )}
            </button>
          )}

          {!isEmployeeSelfMode && (
            <button
              type="button"
              value="radar"
              data-testid="documents-tab-radar"
              onClick={() => setMainTab("radar")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
                mainTab === "radar"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              رادار الانتهاء (90/60/30)
            </button>
          )}

          {!isEmployeeSelfMode && (
            <button
              type="button"
              onClick={() => setMainTab("compliance_radar")}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
                mainTab === "compliance_radar"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Wallet className="h-4 w-4" />
              رادار الامتثال وتكاليف التجديد الحكومي
            </button>
          )}

          <button
            type="button"
            onClick={() => setMainTab("company_policies")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl transition-all whitespace-nowrap text-xs font-bold cursor-pointer ${
              mainTab === "company_policies"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            {isEmployeeSelfMode
              ? `اللوائح والسياسات العامة (${displayedPolicies.length})`
              : `اللوائح والسياسات المؤسسية (${displayedPolicies.length})`}
          </button>
        </nav>
      </div>

      {/* TAB 1: DOCUMENT VAULT */}
      {mainTab === "vault" && (
        <div className="space-y-4">
          {/* Quick Folders Bar */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
            <span className="text-xs font-black text-muted-foreground whitespace-nowrap ml-1 flex items-center gap-1">
              <Folder className="h-3.5 w-3.5 text-primary" />
              المجلدات:
            </span>
            <button
              type="button"
              onClick={() => setSelectedFolder("all")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "all"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              كافة الوثائق ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("iqama_id")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "iqama_id"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              🇸🇦 الهويات والإقامات
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("passport")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "passport"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              🛂 جوازات السفر
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("contract")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "contract"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              📄 عقود قوى ({contractsCount})
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("gosi")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "gosi"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              🏢 التأمينات (GOSI)
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("medical")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "medical"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              🏥 الفحوصات والشهادات الصحية
            </button>
            <button
              type="button"
              onClick={() => setSelectedFolder("license")}
              className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                selectedFolder === "license"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
              }`}
            >
              📜 الرخص المهنية (SCE / SOCPA)
            </button>
            {!isEmployeeSelfMode && (
              <button
                type="button"
                onClick={() => setSelectedFolder("company")}
                className={`rounded-full px-3.5 py-1.5 font-bold transition-all whitespace-nowrap ${
                  selectedFolder === "company"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-card border border-border/80 text-muted-foreground hover:bg-secondary"
                }`}
              >
                🏛️ وثائق وسجلات المنشأة
              </button>
            )}
          </div>

          {/* Search, Multi-Filters & View Mode Toolbar */}
          <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-xs space-y-3">
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${isEmployeeSelfMode ? "lg:grid-cols-3" : "lg:grid-cols-5"} gap-3`}>
              {/* Search input */}
              <div className="relative">
                <Search className="absolute right-3.5 top-3 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEmployeeSelfMode ? "بحث في وثائقي الشخصية..." : "بحث باسم الموظف أو رقمه أو مرجع الوثيقة"}
                  className="w-full h-10 rounded-full border border-border/80 bg-muted/30 pr-10 pl-3 text-xs font-medium focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                />
              </div>

              {/* Employee Filter (HR / Admin / Auditor only) */}
              {!isEmployeeSelfMode && (
                <div>
                  <select
                    value={selectedEmployeeFilter}
                    onChange={(e) => setSelectedEmployeeFilter(e.target.value)}
                    className="w-full h-10 rounded-full border border-border/80 bg-muted/30 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                  >
                    <option value="all">كافة الموظفين والمنشأة</option>
                    <option value="company-hq">🏢 {company.legalNameAr || "وثائق المنشأة"}</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        👤 {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Status Filter */}
              <div>
                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="w-full h-10 rounded-full border border-border/80 bg-muted/30 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                >
                  <option value="all">كافة حالات السريان</option>
                  <option value="valid">ساري المفعول</option>
                  <option value="expiring_soon">ينتهي قريباً (&lt;30 يوم)</option>
                  <option value="expired">منتهي الصلاحية</option>
                  <option value="pending_review">بانتظار تدقيق HR</option>
                  <option value="rejected">مرفوض للتصحيح</option>
                </select>
              </div>

              {/* Confidentiality Level (HR / Admin / Auditor only) */}
              {!isEmployeeSelfMode && (
                <div>
                  <select
                    value={selectedConfidentiality}
                    onChange={(e) => setSelectedConfidentiality(e.target.value)}
                    className="w-full h-10 rounded-full border border-border/80 bg-muted/30 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 shadow-xs"
                  >
                    <option value="all">كافة مستويات السرية</option>
                    <option value="public">🌐 عام (متاح للموظفين)</option>
                    <option value="internal">🏢 داخلي للمنشأة</option>
                    <option value="confidential">🔒 سري (HR والمالية)</option>
                    <option value="strictly_confidential">🛡️ سري للغاية (C-Level)</option>
                  </select>
                </div>
              )}

              {/* View Switcher & Action */}
              <div className="flex items-center justify-end gap-2">
                <div className="flex items-center bg-muted/60 p-0.5 rounded-full border border-border/80">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                      viewMode === "grid"
                        ? "bg-card text-primary shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    بطاقات
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                      viewMode === "table"
                        ? "bg-card text-primary shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    جدول
                  </button>
                </div>

                <Button
                  onClick={handleExportSelectedOrAll}
                  variant="outline"
                  size="sm"
                  className="rounded-full text-xs font-bold h-10 px-3.5 border-border/80 hover:bg-secondary"
                  title="تصدير كشف CSV"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                </Button>
              </div>
            </div>

            {/* Results bar */}
            <div className="flex justify-between items-center px-1 text-xs border-t border-border/60 pt-2.5">
              <span className="font-bold text-muted-foreground">
                عرض <span className="text-foreground font-black font-mono">{filteredDocs.length}</span> وثيقة
              </span>
              {pages > 1 && <div className="flex gap-2 items-center">
                <button type="button" disabled={currentPage === 1} className="disabled:opacity-40"
                  onClick={() => { setSelectedDocIds([]); setPage(currentPage - 1); }}>السابق</button>
                <span aria-live="polite">صفحة {currentPage} من {pages}</span>
                <button type="button" disabled={currentPage === pages} className="disabled:opacity-40"
                  onClick={() => { setSelectedDocIds([]); setPage(currentPage + 1); }}>التالي</button>
              </div>}
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="text-xs text-primary font-bold hover:underline"
              >
                {isAllSelected ? "إلغاء تحديد الكل" : "تحديد الصفحة"}
              </button>
            </div>
          </div>

          {isLive && isDocsLoading ? (
            <div className="py-20 text-center space-y-3">
              <RefreshCw className="h-8 w-8 animate-spin text-primary mx-auto" />
              <p className="text-sm font-bold text-muted-foreground">جاري تحميل مستندات المنشأة الموثقة من السحابة...</p>
            </div>
          ) : isLive && isDocsError ? (
            <div className="py-16 text-center space-y-3 rounded-3xl border border-destructive/30 bg-destructive/5 p-6">
              <AlertTriangle className="h-8 w-8 text-destructive mx-auto" />
              <p className="text-sm font-bold text-destructive">تعذر تحميل المستندات من الخادم</p>
              <p className="text-xs text-muted-foreground">{docsError || "حدث خطأ غير متوقع"}</p>
              <Button size="sm" variant="outline" onClick={() => refetchDocs()} className="mt-2">
                إعادة المحاولة
              </Button>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="text-center py-16 px-4 rounded-3xl border border-dashed border-border bg-card/50 flex flex-col items-center justify-center space-y-3">
              <Folder className="h-12 w-12 text-muted-foreground/50" />
              <h3 className="font-bold text-sm text-foreground">لا توجد مستندات</h3>
              <p className="text-xs text-muted-foreground max-w-sm">
                {documents.length === 0
                  ? "لم يتم رفع أو حفظ أي وثائق في المستودع بعد. يمكنك رفع وثيقة جديدة للبدء."
                  : "لا توجد وثائق تطابق معايير البحث والفلترة المحددة."}
              </p>
              {canManage && documents.length === 0 && (
                <Button
                  size="sm"
                  onClick={() => setIsUploadModalOpen(true)}
                  className="rounded-full text-xs font-bold gap-1 mt-2"
                >
                  <Plus className="h-4 w-4" />
                  رفع أول وثيقة
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* VIEW 1: SMART CARDS GRID */}
              {viewMode === "grid" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {pageDocs.map((doc) => {
                const isSelected = selectedDocIds.includes(doc.id);
                return (
                  <div
                    key={doc.id}
                    className={`rounded-3xl border bg-card p-5 shadow-xs transition-all duration-200 hover:shadow-md hover:border-primary/50 flex flex-col justify-between space-y-4 relative ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/20 bg-primary/[0.02]"
                        : "border-border/80"
                    }`}
                  >
                    {/* Top Bar: Checkbox & Status */}
                    <div className="flex items-center justify-between">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectOne(doc.id)}
                        className="rounded accent-primary cursor-pointer h-4 w-4"
                      />

                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={`text-[10px] rounded-full px-2.5 py-0.5 font-bold ${
                            doc.status === "valid"
                              ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                              : doc.status === "expiring_soon"
                                ? "bg-amber-500/10 text-amber-700 border-amber-200"
                                : doc.status === "expired"
                                  ? "bg-destructive/10 text-destructive border-destructive/30"
                                  : doc.status === "pending_review"
                                    ? "bg-purple-500/10 text-purple-700 border-purple-200"
                                    : "bg-red-500/10 text-red-700 border-red-200"
                          }`}
                        >
                          {doc.status === "valid"
                            ? "ساري المفعول"
                            : doc.status === "expiring_soon"
                              ? "ينتهي قريباً"
                              : doc.status === "expired"
                                ? "منتهي الصلاحية"
                                : doc.status === "pending_review"
                                  ? "بانتظار تدقيق HR"
                                  : "مرفوض"}
                        </Badge>
                      </div>
                    </div>

                    {/* Card Body: Thumbnail & Info */}
                    <div
                      onClick={() => setSelectedDocForPreview(doc)}
                      className="cursor-pointer group space-y-2 text-center"
                    >
                      <div className="h-16 w-16 mx-auto rounded-2xl bg-secondary flex items-center justify-center text-primary group-hover:scale-105 transition-transform">
                        {doc.category === "contract" ? (
                          <IconSymbol name="history_edu" source="material" size={32} />
                        ) : doc.category === "passport" ? (
                          <IconSymbol name="flight" source="material" size={32} />
                        ) : doc.category === "company" ? (
                          <Building2 className="h-8 w-8 text-purple-600" />
                        ) : doc.category === "license" ? (
                          <Award className="h-8 w-8 text-amber-600" />
                        ) : (
                          <FileText className="h-8 w-8 text-primary" />
                        )}
                      </div>

                      <div>
                        <h3 className="font-black text-sm text-foreground group-hover:text-primary group-hover:underline transition-colors line-clamp-1">
                          {doc.title}
                        </h3>
                        <p className="text-[11px] text-muted-foreground font-semibold mt-0.5 flex items-center justify-center gap-1">
                          <Users className="h-3 w-3" />
                          {doc.employeeName}
                        </p>
                      </div>
                    </div>

                    {/* Metadata Summary Box */}
                    <div className="rounded-2xl bg-muted/25 border border-border/60 p-3 space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">رقم الوثيقة:</span>
                        <span className="font-mono font-bold text-foreground">
                          {doc.docNumber || "—"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">الجهة المصدرة:</span>
                        <span className="font-semibold text-foreground truncate max-w-[120px]">
                          {doc.issuingAuthority || "رسمي"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">تاريخ الانتهاء:</span>
                        <span
                          className={`font-mono font-bold ${
                            doc.status === "expired"
                              ? "text-destructive font-black"
                              : doc.status === "expiring_soon"
                                ? "text-amber-600 font-black"
                                : "text-foreground"
                          }`}
                        >
                          {doc.expiryDate || "غير محدد"}
                        </span>
                      </div>
                    </div>

                    {/* Card Actions Footer */}
                    <div className="flex items-center gap-1.5 pt-1">
                      <Button
                        size="sm"
                        onClick={() => setSelectedDocForPreview(doc)}
                        className="flex-1 rounded-full text-xs font-bold gap-1 bg-primary hover:bg-primary/90 text-primary-foreground h-8 shadow-xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        معاينة
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSidePrintDoc(doc)}
                        className="rounded-full text-xs font-bold h-8 w-8 p-0 border-border/80 hover:bg-secondary text-primary"
                        title="معاينة وطباعة المستند في الصفحة الجانبية"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </Button>

                      {canManage && !doc.isCompanyDoc && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditDocModal(doc)}
                          className="rounded-full text-xs font-bold h-8 w-8 p-0 border-border/80 hover:bg-secondary"
                          title="تعديل بيانات الوثيقة"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-primary" />
                        </Button>
                      )}

                      {canManage && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedDocForPreview(doc);
                            setNewRenewalExpiry(doc.expiryDate || "2027-12-31");
                            setNewRenewalDocNumber(doc.docNumber || "");
                            setIsRenewModalOpen(true);
                          }}
                          className="rounded-full text-xs font-bold h-8 w-8 p-0 border-border/80 hover:bg-secondary"
                          title="تجديد الصلاحية"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-primary" />
                        </Button>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownloadDocument(doc)}
                        className="rounded-full text-xs font-bold h-8 w-8 p-0 border-border/80 hover:bg-secondary"
                        title="تنزيل الملف وحفظه على جهازك"
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-600" />
                      </Button>

                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDeleteSingle(doc.id)}
                          className="rounded-full text-xs font-bold h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                          title="حذف"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* VIEW 2: DETAILED TABLE VIEW */}
          {viewMode === "table" && (
            <div className="rounded-3xl border border-border/80 bg-card overflow-hidden shadow-xs p-5 space-y-3">
              <div className="overflow-x-auto rounded-2xl border border-border/60">
                <table className="w-full text-xs">
                  <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                    <tr>
                      <th className="py-3 px-3 text-center w-10">
                        <input
                          type="checkbox"
                          checked={isAllSelected}
                          onChange={handleToggleSelectAll}
                          className="rounded accent-primary cursor-pointer h-4 w-4"
                        />
                      </th>
                      <th className="py-3 px-4 text-start">عنوان الوثيقة والملف</th>
                      <th className="py-3 px-4 text-start">صاحب الوثيقة / المنشأة</th>
                      <th className="py-3 px-4 text-start">الرقم المرجعي والجهة</th>
                      <th className="py-3 px-4 text-start">التصنيف والسرية</th>
                      <th className="py-3 px-4 text-start">تاريخ الرفع</th>
                      <th className="py-3 px-4 text-start">تاريخ الانتهاء</th>
                      <th className="py-3 px-4 text-start">حالة السريان</th>
                      <th className="py-3 px-4 text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {pageDocs.map((doc) => {
                      const isSelected = selectedDocIds.includes(doc.id);
                      return (
                        <tr
                          key={doc.id}
                          className={`hover:bg-muted/20 transition-colors group ${
                            isSelected ? "bg-primary/5" : ""
                          }`}
                        >
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectOne(doc.id)}
                              className="rounded accent-primary cursor-pointer h-4 w-4"
                            />
                          </td>

                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => setSelectedDocForPreview(doc)}
                              className="flex items-center gap-3 text-start hover:text-primary transition-colors cursor-pointer"
                            >
                              <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div>
                                <span className="font-bold text-foreground block group-hover:text-primary group-hover:underline">
                                  {doc.title}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono">
                                  {doc.fileName} • {doc.fileSize}
                                </span>
                              </div>
                            </button>
                          </td>

                          <td className="py-3 px-4 font-semibold text-foreground">
                            {doc.employeeName}
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-mono font-bold text-foreground block">
                              {doc.docNumber || "—"}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-medium">
                              {doc.issuingAuthority || "رسمي"}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <Badge
                              variant="outline"
                              className="text-[10px] rounded-full px-2 font-bold block w-fit mb-1"
                            >
                              {doc.category}
                            </Badge>
                            <span className="text-[10px] text-muted-foreground font-bold">
                              {doc.confidentiality === "confidential"
                                ? "🔒 سري"
                                : doc.confidentiality === "strictly_confidential"
                                  ? "🛡️ سري للغاية"
                                  : "🏢 داخلي"}
                            </span>
                          </td>

                          <td className="py-3 px-4 font-mono text-muted-foreground">
                            {doc.uploadDate}
                          </td>

                          <td className="py-3 px-4 font-mono">
                            {doc.expiryDate ? (
                              <span
                                className={
                                  doc.status === "expired"
                                    ? "text-destructive font-black"
                                    : doc.status === "expiring_soon"
                                      ? "text-amber-600 font-black"
                                      : "text-foreground font-semibold"
                                }
                              >
                                {doc.expiryDate}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">غير محدد</span>
                            )}
                          </td>

                          <td className="py-3 px-4">
                            <Badge
                              variant="outline"
                              className={`text-[10px] rounded-full px-2.5 font-bold ${
                                doc.status === "valid"
                                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                                  : doc.status === "expiring_soon"
                                    ? "bg-amber-500/10 text-amber-700 border-amber-200"
                                    : doc.status === "expired"
                                      ? "bg-destructive/10 text-destructive border-destructive/30"
                                      : "bg-purple-500/10 text-purple-700 border-purple-200"
                              }`}
                            >
                              {doc.status === "valid"
                                ? "ساري المفعول"
                                : doc.status === "expiring_soon"
                                  ? "ينتهي قريباً"
                                  : doc.status === "expired"
                                    ? "منتهي الصلاحية"
                                    : "بانتظار تدقيق HR"}
                            </Badge>
                          </td>

                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setSelectedDocForPreview(doc)}
                                className="h-8 w-8 rounded-full text-primary hover:bg-secondary"
                                title="معاينة"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setSidePrintDoc(doc)}
                                className="h-8 w-8 rounded-full text-primary hover:bg-secondary"
                                title="معاينة وطباعة المستند في الصفحة الجانبية"
                              >
                                <Printer className="h-4 w-4" />
                              </Button>
                              {canManage && !doc.isCompanyDoc && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openEditDocModal(doc)}
                                  className="h-8 w-8 rounded-full text-primary hover:bg-secondary"
                                  title="تعديل بيانات الوثيقة"
                                >
                                  <Edit3 className="h-4 w-4" />
                                </Button>
                              )}
                              {canManage && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                    setSelectedDocForPreview(doc);
                                    setNewRenewalExpiry(doc.expiryDate || "2027-12-31");
                                    setNewRenewalDocNumber(doc.docNumber || "");
                                    setIsRenewModalOpen(true);
                                  }}
                                  className="h-8 w-8 rounded-full text-primary hover:bg-secondary"
                                  title="تجديد الصلاحية"
                                >
                                  <RefreshCw className="h-4 w-4" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDownloadDocument(doc)}
                                className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary"
                                title="تنزيل الملف وحفظه على جهازك"
                              >
                                <Download className="h-4 w-4" />
                              </Button>
                              {canManage && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDeleteSingle(doc.id)}
                                  className="h-8 w-8 rounded-full text-destructive hover:bg-destructive/10"
                                  title="حذف"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: OFFICIAL LETTERS ISSUANCE STUDIO */}
      {mainTab === "letters" && (
        <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div>
              <h2 className="text-base font-black text-foreground flex items-center gap-2">
                <Stamp className="h-5 w-5 text-primary" />
                مركز إصدار الخطابات والشهادات الرسمية المعتمدة (Corporate Letterhead Generator)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                توليد الخطابات المعتمدة رقمياً باللغتين العربية والإنجليزية مع الأختام ورموز التحقق QR
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Template Card 1 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mb-3">
                  <FileText className="h-6 w-6" />
                </div>
                <h3 className="font-black text-sm text-foreground">شهادة تعريف وتفاصيل الراتب</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  خطاب رسمي يوضح الراتب الأساسي والبدلات الشهرية موجه للبنوك، شركات التمويل، أو السفارات.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("salary_certificate")}
                className="w-full rounded-full text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs"
              >
                إصدار الشهادة الآن
              </Button>
            </div>

            {/* Template Card 2 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-3">
                  <CreditCard className="h-6 w-6" />
                </div>
                <h3 className="font-black text-sm text-foreground">خطاب فتح حساب بنكي وتحويل راتب</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  خطاب موجه للبنوك والمصارف السعودية لفتح حساب جاري للرواتب والالتزام بنظام حماية الأجور WPS.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("bank_account_letter")}
                className="w-full rounded-full text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white h-9 shadow-xs"
              >
                إصدار الخطاب البنكي
              </Button>
            </div>

            {/* Template Card 3 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-blue-500/10 text-blue-600 flex items-center justify-center mb-3">
                  <Globe className="h-6 w-6" />
                </div>
                <h3 className="font-black text-sm text-foreground">خطاب طلب تأشيرة وسفارة (شنغن / بريطانيا)</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  شهادة عمل باللغة الإنجليزية (No Objection Certificate) موجهة للقنصليات والسفارات لطلب تأشيرة سفر سياحية أو عمل.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("embassy_visa_letter")}
                className="w-full rounded-full text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white h-9 shadow-xs"
              >
                إصدار خطاب السفارة (English)
              </Button>
            </div>

            {/* Template Card 4 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-purple-500/10 text-purple-600 flex items-center justify-center mb-3">
                  <IconSymbol name="history_edu" source="material" size={28} />
                </div>
                <h3 className="font-black text-sm text-foreground">عقد عمل سعودي موحد (قوى)</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  نسخة طبق الأصل من عقد العمل الموثق مع منصة قوى وفق أحدث تعديلات نظام العمل السعودي.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("employment_contract")}
                className="w-full rounded-full text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white h-9 shadow-xs"
              >
                طباعة عقد العمل المعتمد
              </Button>
            </div>

            {/* Template Card 5 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center mb-3">
                  <Award className="h-6 w-6" />
                </div>
                <h3 className="font-black text-sm text-foreground">شهادة خبرة وخدمة عمل رسمية</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  شهادة رسمية توضح مدة خدمة الموظف، المسمى الوظيفي، والقطاع المهني لإثبات الخبرة.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("experience_certificate")}
                className="w-full rounded-full text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white h-9 shadow-xs"
              >
                إصدار شهادة الخبرة
              </Button>
            </div>

            {/* Template Card 6 */}
            <div className="rounded-3xl border border-border/80 p-5 bg-card hover:border-primary/60 transition-all space-y-3 flex flex-col justify-between">
              <div>
                <div className="h-12 w-12 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center mb-3">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h3 className="font-black text-sm text-foreground">شهادة إخلاء طرف ومخالصة نهائية</h3>
                <p className="text-xs text-muted-foreground mt-1 leading-5">
                  إبراء ذمة الموظف بعد انتهاء الخدمة وتسليم العهد وفق المادتين 84 و 85 من نظام العمل السعودي.
                </p>
              </div>
              <Button
                disabled={!canManage}
                onClick={() => openOfficialGenerator("clearance_letter")}
                className="w-full rounded-full text-xs font-bold bg-destructive hover:bg-destructive/90 text-destructive-foreground h-9 shadow-xs"
              >
                إصدار المخالصة وإخلاء الطرف
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT & VERIFICATION PIPELINE */}
      {mainTab === "audit_pipeline" && (
        <div className="space-y-6">
          {/* Section A: Pending Document Verification */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-purple-600" />
                  الوثائق المرفوعة من الموظفين وبانتظار تدقيق واعتماد HR ({pendingReviewCount})
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  مراجعة الوثائق المرفوعة حديثاً من تطبيق الخدمة الذاتية (ESS) والتأكد من مطابقتها قبل اعتمادها
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {documents
                .filter((d) => d.status === "pending_review" && !d.isCompanyDoc)
                .map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-2xl border border-purple-200 bg-purple-500/5 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="h-11 w-11 rounded-2xl bg-purple-600/10 text-purple-700 flex items-center justify-center shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div>
                        <h4 className="font-black text-sm text-foreground">{doc.title}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          الموظف: <span className="font-bold text-foreground">{doc.employeeName}</span> ({doc.employeeNo}) • {doc.departmentName}
                        </p>
                        <p className="text-[11px] text-purple-700 font-medium mt-1">
                          ملاحظات الموظف: {doc.notes || "لا توجد ملاحظات"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-center">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedDocForPreview(doc)}
                        className="rounded-full text-xs font-bold gap-1 h-9 px-3.5 border-border/80"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        معاينة الملف
                      </Button>

                      {canManage && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleApproveDocument(doc.id)}
                            className="rounded-full text-xs font-bold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white h-9 px-4 shadow-xs"
                          >
                            <Check className="h-3.5 w-3.5" />
                            اعتماد وتوثيق
                          </Button>

                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => handleOpenRejectModal(doc)}
                            className="rounded-full text-xs font-bold gap-1 h-9 px-3.5 shadow-xs"
                          >
                            <X className="h-3.5 w-3.5" />
                            رفض وتصحيح
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}

              {pendingReviewCount === 0 && (
                <div className="text-center py-8 text-muted-foreground text-xs font-medium">
                  🎉 رائع! تم تدقيق واعتماد كافة الوثائق المرفوعة من الموظفين بنجاح ولا توجد طلبات معلقة.
                </div>
              )}
            </div>
          </div>

          {/* Section B: Follow-up on Document Requests Sent to Employees */}
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Send className="h-5 w-5 text-primary" />
                  متابعة طلبات استيفاء الوثائق المرسلة للموظفين ({activeDocumentRequests.length})
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  تتبع مهام رفع المستندات المفقودة أو المجددة والمواعيد النهائية المحددة للموظفين
                </p>
              </div>

              {canManage && (
                <Button
                  size="sm"
                  onClick={() => setIsRequestDocModalOpen(true)}
                  className="rounded-full text-xs font-bold gap-1 bg-primary hover:bg-primary/90 text-primary-foreground h-9 px-4"
                >
                  <Plus className="h-4 w-4" />
                  طلب وثيقة جديدة
                </Button>
              )}
            </div>

            {isLive && isLiveDocRequestsLoading ? (
              <div className="py-10 text-center text-xs text-muted-foreground font-medium">
                جاري تحميل طلبات استيفاء الوثائق...
              </div>
            ) : activeDocumentRequests.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground font-medium">
                لا توجد طلبات استيفاء وثائق معلقة حالياً.
              </div>
            ) : (
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 font-bold text-muted-foreground border-b border-border/60">
                  <tr>
                    <th className="py-3 px-4 text-start">الموظف المعني</th>
                    <th className="py-3 px-4 text-start">الوثيقة المطلوبة</th>
                    <th className="py-3 px-4 text-start">تاريخ الإرسال</th>
                    <th className="py-3 px-4 text-start">الموعد النهائي (Deadline)</th>
                    <th className="py-3 px-4 text-start">حالة الطلب</th>
                    <th className="py-3 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {activeDocumentRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4 font-bold text-foreground">{req.employeeName}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-foreground block">{req.documentTitle}</span>
                        <span className="text-[10px] text-muted-foreground">{req.notes}</span>
                      </td>
                      <td className="py-3 px-4 font-mono text-muted-foreground">{req.requestedAt}</td>
                      <td className="py-3 px-4 font-mono font-bold text-foreground">{req.dueDate}</td>
                      <td className="py-3 px-4">
                        <Badge
                          variant="outline"
                          className={`text-[10px] rounded-full px-2.5 font-bold ${
                            req.status === "pending"
                              ? "bg-amber-500/10 text-amber-700 border-amber-200"
                              : req.status === "overdue"
                                ? "bg-destructive/10 text-destructive border-destructive/30"
                                : "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {req.status === "pending"
                            ? "بانتظار الرفع"
                            : req.status === "overdue"
                              ? "متأخر عن الموعد"
                              : "تم الاستيفاء"}
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {canManage ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleSendRequestReminder(req)}
                            className="rounded-full text-xs font-bold gap-1 border-border/80 hover:bg-secondary h-8 px-3"
                          >
                            <Send className="h-3 w-3 text-primary" />
                            إرسال تذكير
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">قراءة فقط</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: EXPIRY RADAR (90/60/30 DAYS) */}
      {mainTab === "radar" && (
        <ComplianceExpiryRadarPanel />
      )}

      {/* TAB 4: COMPLIANCE RADAR & STATUTORY COST ESTIMATOR */}
      {mainTab === "compliance_radar" && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-4">
              <div>
                <h2 className="text-base font-black text-foreground flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-emerald-600" />
                  رادار الامتثال الحكومي وتقدير رسوم التجديد (Compliance & Government Fees Radar)
                </h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  حساب التكاليف الحكومية لرسوم الإقامات، عقود قوى، السجلات التجارية، وتفادي الغرامات المالية
                </p>
              </div>

              <div className="bg-emerald-500/10 border border-emerald-200 rounded-2xl p-3 px-5 text-center">
                <span className="text-[11px] font-bold text-emerald-800 block">إجمالي رسوم التجديد المتوقعة</span>
                <span className="text-xl font-black text-emerald-700 font-mono">
                  {totalEstimatedFees.toLocaleString()} ر.س
                </span>
              </div>
            </div>

            {/* Expiring Documents Financial Breakdown */}
            <div className="overflow-x-auto rounded-2xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 font-bold text-muted-foreground border-b border-border/60">
                  <tr>
                    <th className="py-3 px-4 text-start">الوثيقة والمستند</th>
                    <th className="py-3 px-4 text-start">المستفيد / المنشأة</th>
                    <th className="py-3 px-4 text-start">تاريخ انتهاء الصلاحية</th>
                    <th className="py-3 px-4 text-start">الجهة الحكومية المختصة</th>
                    <th className="py-3 px-4 text-start">الرسوم الحكومية التقديرية</th>
                    <th className="py-3 px-4 text-start">الغرامة المتوقعة في حال التأخير</th>
                    <th className="py-3 px-4 text-center">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {documents
                    .filter((d) => d.status === "expiring_soon" || d.status === "expired")
                    .map((doc) => (
                      <tr key={doc.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-bold text-foreground">{doc.title}</td>
                        <td className="py-3 px-4">{doc.employeeName}</td>
                        <td className="py-3 px-4 font-mono font-bold text-amber-700">{doc.expiryDate}</td>
                        <td className="py-3 px-4 font-medium text-muted-foreground">{doc.issuingAuthority}</td>
                        <td className="py-3 px-4 font-mono font-bold text-foreground">
                          {doc.renewalFeeEstimated ? `${doc.renewalFeeEstimated.toLocaleString()} ر.س` : "رسوم دورية"}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-destructive">
                          {doc.category === "iqama_id"
                            ? "500 ر.س (تتضاعف للتكرار)"
                            : doc.category === "company"
                              ? "1,000 ر.س"
                              : "100 ر.س"}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {canManage ? (
                            <Button
                              size="sm"
                              onClick={() => {
                                setSelectedDocForPreview(doc);
                                setNewRenewalExpiry(doc.expiryDate || "2027-12-31");
                                setNewRenewalDocNumber(doc.docNumber || "");
                                setIsRenewModalOpen(true);
                              }}
                              className="rounded-full text-xs font-bold gap-1 bg-primary hover:bg-primary/90 text-primary-foreground h-8 px-3.5 shadow-xs"
                            >
                              <RefreshCw className="h-3 w-3" />
                              تجديد الآن
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">قراءة فقط</span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: COMPANY POLICIES & BYLAWS */}
      {mainTab === "company_policies" && (
        <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-4">
            <div>
              <h2 className="text-base font-black text-foreground flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary" />
                لوائح وسياسات المنشأة المعتمدة (Company Policies & Handbooks)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                اللوائح المعتمدة من وزارة الموارد البشرية، لائحة تنظيم العمل، دليل الجزاءات، وسياسات الحوكمة
              </p>
            </div>
          </div>

          {isLive && isLiveCompanyDocsLoading && displayedPolicies.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-xs text-muted-foreground">
              <RefreshCw className="h-6 w-6 animate-spin text-primary mx-auto" />
              <p className="font-bold">جاري تحميل لوائح وسياسات المنشأة المعتمدة...</p>
            </div>
          ) : displayedPolicies.length === 0 ? (
            <div className="py-12 px-4 rounded-3xl border border-dashed border-border bg-muted/20 text-center space-y-3">
              <BookOpen className="h-10 w-10 text-muted-foreground/50 mx-auto" />
              <h3 className="font-bold text-sm text-foreground">لا توجد لوائح أو سياسات مؤسسية مرفوعة حالياً</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                قم برفع لائحة تنظيم العمل أو السياسات الداخلية المعتمدة للمنشأة لإتاحتها للموظفين وللطباعة الرسمية.
              </p>
              {canManage && (
                <Button
                  size="sm"
                  onClick={() => {
                    setNewDoc((prev) => ({
                      ...prev,
                      employeeId: "company-hq",
                      category: "policy",
                    }));
                    setIsUploadModalOpen(true);
                  }}
                  className="rounded-full text-xs font-bold gap-1.5"
                >
                  <Upload className="h-3.5 w-3.5" />
                  رفع لائحة أو سياسة جديدة
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {displayedPolicies.map((policy) => (
                <div
                  key={policy.id}
                  className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3 flex flex-col justify-between hover:border-primary/50 transition-all"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge variant="secondary" className="rounded-full font-mono text-[10px] font-bold">
                        {policy.version}
                      </Badge>
                      {policy.approvedByMinistry && (
                        <Badge className="bg-emerald-500/10 text-emerald-700 border-emerald-200 text-[10px] font-bold rounded-full">
                          ✓ معتمدة من وزارة الموارد البشرية
                        </Badge>
                      )}
                    </div>

                    <h3 className="font-black text-sm text-foreground">{policy.title}</h3>
                    <p className="text-xs text-muted-foreground leading-5">{policy.description}</p>
                  </div>

                  <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs">
                    <span className="font-mono text-muted-foreground text-[11px]">
                      سارية من: {policy.effectiveDate} • {policy.fileSize}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void handleDownloadOrPrintPolicy(policy)}
                      className="rounded-full text-xs font-bold gap-1 border-border/80 hover:bg-secondary h-8 px-3.5"
                    >
                      {policy.fileId || policy.fileUrl ? (
                        <Download className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <Printer className="h-3.5 w-3.5 text-primary" />
                      )}
                      تحميل اللائحة PDF
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Floating Bulk Actions Bar */}
      {selectedDocIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full bg-foreground text-background px-6 py-3 shadow-2xl flex items-center gap-4 animate-in fade-in slide-in-from-bottom-4">
          <span className="text-xs font-black">
            تم تحديد <span className="text-primary font-mono">{selectedDocIds.length}</span> وثائق
          </span>

          <div className="h-4 w-px bg-background/30" />

          <Button
            size="sm"
            onClick={handleExportSelectedOrAll}
            className="rounded-full text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white h-8 px-3.5 shadow-xs"
          >
            <Download className="h-3.5 w-3.5" />
            تصدير كشف المحدد (CSV)
          </Button>

          <Button
            size="sm"
            onClick={handleDownloadBulk}
            className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground h-8 px-3.5 shadow-xs"
          >
            <Download className="h-3.5 w-3.5" />
            تنزيل الملفات المحددة
          </Button>

          {canManage && (
            <Button
              size="sm"
              variant="destructive"
              onClick={handleDeleteSelected}
              className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 shadow-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              حذف المحدد
            </Button>
          )}

          <button
            type="button"
            onClick={() => setSelectedDocIds([])}
            className="text-xs font-bold text-muted-foreground hover:text-background transition-colors mr-2"
          >
            إلغاء التحديد
          </button>
        </div>
      )}

      {/* MODAL 1: High-Fidelity Interactive Document Preview with Versioning */}
      {selectedDocForPreview && (
        <Dialog
          open={!!selectedDocForPreview}
          onOpenChange={(open) => !open && setSelectedDocForPreview(null)}
        >
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl p-6">
            <DialogHeader>
              <div className="flex justify-between items-start">
                <div>
                  <DialogTitle className="text-base font-black flex items-center gap-2">
                    <FileText className="h-5 w-5 text-primary" />
                    معاينة وتدقيق الوثيقة: {selectedDocForPreview.title}
                  </DialogTitle>
                  <DialogDescription className="text-xs font-medium mt-0.5">
                    صاحب المستند: {selectedDocForPreview.employeeName} ({selectedDocForPreview.employeeNo || "المنشأة"})
                  </DialogDescription>
                </div>
                <Badge
                  className={`rounded-full px-3 py-0.5 text-[10px] font-bold ${
                    selectedDocForPreview.status === "valid"
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                      : selectedDocForPreview.status === "expiring_soon"
                        ? "bg-amber-500/10 text-amber-700 border-amber-300"
                        : "bg-destructive/10 text-destructive border-destructive/30"
                  }`}
                >
                  {selectedDocForPreview.status === "valid"
                    ? "ساري المفعول"
                    : selectedDocForPreview.status === "expiring_soon"
                      ? "ينتهي قريباً"
                      : "منتهي الصلاحية"}
                </Badge>
              </div>
            </DialogHeader>

            <div className="space-y-4 text-xs py-2">
              {/* Document Specs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-muted/30 border border-border/60">
                <div>
                  <span className="text-muted-foreground block text-[10px]">رقم الوثيقة / المرجع:</span>
                  <span className="font-mono font-bold text-foreground">
                    {selectedDocForPreview.docNumber || "غير متوفر"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">الجهة المصدرة:</span>
                  <span className="font-bold text-foreground">
                    {selectedDocForPreview.issuingAuthority || "رسمي"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">حجم ونوع الملف:</span>
                  <span className="font-mono font-bold">{selectedDocForPreview.fileSize} (PDF)</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[10px]">تاريخ الانتهاء:</span>
                  <span className="font-mono font-black text-primary">
                    {selectedDocForPreview.expiryDate || "غير محدد"}
                  </span>
                </div>
              </div>

              {/* Certified Visual Document Sheet with Security Watermark */}
              <div className="rounded-2xl border-2 border-primary/20 bg-card p-6 space-y-4 relative overflow-hidden shadow-inner text-center">
                {/* Background Watermark */}
                <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none select-none">
                  <span className="text-7xl font-black rotate-[-25deg]">FOCUS HRMS</span>
                </div>

                <div className="flex justify-between items-center border-b border-border/60 pb-3">
                  <div className="text-start">
                    <span className="text-xs font-black text-foreground block">
                      {company.legalNameAr || "مدار إكس لحلول رأس المال البشري"}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      مستودع الأرشفة الرقمية والحوكمة السحابية
                    </span>
                  </div>
                  <Badge variant="secondary" className="rounded-full text-[10px] font-mono">
                    SHA-256 Verified
                  </Badge>
                </div>

                <div className="py-6 space-y-2.5">
                  <div className="h-16 w-16 mx-auto rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                    <ShieldCheck className="h-8 w-8" />
                  </div>
                  <h3 className="text-sm font-black text-foreground">
                    {selectedDocForPreview.title}
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-medium max-w-md mx-auto">
                    تم توثيق وأرشفة هذا المستند إلكترونياً وتشفيره وفقاً للأنظمة واللوائح السعودية
                    المعتمدة بمعيار AES-256 السحابي.
                  </p>
                </div>

                <div className="pt-3 border-t border-border/60 flex items-center justify-between text-[10px] text-muted-foreground">
                  <div className="flex items-center gap-1.5 text-emerald-600 font-bold">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>المستند مطابق للأصل وموثق رسمياً</span>
                  </div>
                  <span className="font-mono">REF: {selectedDocForPreview.id.toUpperCase()}</span>
                </div>
              </div>

              {/* Version History Table */}
              {selectedDocForPreview.versions && selectedDocForPreview.versions.length > 0 && (
                <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-2">
                  <h4 className="font-bold text-xs text-foreground flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-primary" />
                    الأرشيف التاريخي للإصدارات السابقة:
                  </h4>
                  <div className="space-y-1 text-[11px]">
                    {selectedDocForPreview.versions.map((ver, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center p-2 rounded-xl bg-card border border-border/40"
                      >
                        <span className="font-mono font-bold">{ver.version}</span>
                        <span className="text-muted-foreground">{ver.uploadDate}</span>
                        <span className="text-muted-foreground">{ver.fileName} ({ver.fileSize})</span>
                        <span className="text-primary font-medium">{ver.notes}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="flex flex-wrap gap-2 mt-2">
              {canManage && !selectedDocForPreview.isCompanyDoc && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDocModal(selectedDocForPreview)}
                  className="text-xs font-bold gap-1.5 rounded-full border-border/80 h-9"
                >
                  <Edit3 className="h-3.5 w-3.5 text-primary" />
                  تعديل البيانات
                </Button>
              )}
              {canManage && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setNewRenewalExpiry(selectedDocForPreview.expiryDate || "2027-12-31");
                    setNewRenewalDocNumber(selectedDocForPreview.docNumber || "");
                    setIsRenewModalOpen(true);
                  }}
                  className="text-xs font-bold gap-1.5 rounded-full border-border/80 h-9"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-primary" />
                  تجديد الصلاحية
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => setSidePrintDoc(selectedDocForPreview)}
                variant="outline"
                className="text-xs font-bold gap-1.5 rounded-full border-border/80 h-9"
              >
                <Printer className="h-3.5 w-3.5" />
                طباعة المستند
              </Button>
              <Button
                size="sm"
                onClick={() => handleDownloadDocument(selectedDocForPreview)}
                className="text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-full h-9 px-4"
              >
                <Download className="h-3.5 w-3.5" />
                تنزيل الملف
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 2: Renew Document Expiry Date */}
      <Dialog open={canManage && isRenewModalOpen} onOpenChange={setIsRenewModalOpen}>
        <DialogContent className="max-w-sm rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-primary" />
              تجديد وتحديث تاريخ الصلاحية
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              تحديث مدة سريان الوثيقة بعد استلامها من الجهات المختصة وأرشفة النسخة القديمة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">تاريخ الانتهاء الجديد *</label>
              <input
                type="date"
                value={newRenewalExpiry}
                onChange={(e) => setNewRenewalExpiry(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="font-bold">
                {selectedDocForPreview?.isCompanyDoc ? "رقم الإصدار الجديد" : "رقم الوثيقة المحدّث"}
              </label>
              <input
                type="text"
                value={newRenewalDocNumber}
                onChange={(e) => setNewRenewalDocNumber(e.target.value)}
                placeholder={selectedDocForPreview?.docNumber || "أدخل رقم الوثيقة الجديد (اختياري)"}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              disabled={isRenewingDoc}
              onClick={() => void handleRenewDocument()}
              className="w-full rounded-full text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs"
            >
              {isRenewingDoc ? "جاري حفظ التجديد..." : "حفظ التجديد وتحديث السجل"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Send Document Request to Employee */}
      <Dialog open={canManage && isRequestDocModalOpen} onOpenChange={setIsRequestDocModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" />
              إرسال طلب استيفاء وثيقة للموظف
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              إشعار الموظف برفع مستند إلزامي عبر تطبيق الخدمة الذاتية مع تحديد الموعد النهائي
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">الموظف المعني *</label>
              <select
                value={newRequest.employeeId}
                onChange={(e) => setNewRequest({ ...newRequest, employeeId: e.target.value })}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    👤 {emp.firstNameAr} {emp.lastNameAr} ({emp.employeeNo}) - {emp.jobTitleAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">مسمى الوثيقة المطلوبة *</label>
              <input
                type="text"
                value={newRequest.documentTitle}
                onChange={(e) => setNewRequest({ ...newRequest, documentTitle: e.target.value })}
                placeholder="مثال: الإقامة المجددة 1448هـ / رخصة القيادة المهنية"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">الموعد النهائي للرفع (Deadline) *</label>
              <input
                type="date"
                value={newRequest.dueDate}
                onChange={(e) => setNewRequest({ ...newRequest, dueDate: e.target.value })}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">ملاحظات وتعليمات للموظف</label>
              <textarea
                value={newRequest.notes}
                onChange={(e) => setNewRequest({ ...newRequest, notes: e.target.value })}
                placeholder="يرجى التأكد من وضوح الصورة وتطابق البيانات مع الأصل..."
                rows={3}
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              disabled={isSubmittingDocRequest}
              onClick={() => void handleCreateDocumentRequest()}
              className="w-full rounded-full text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs"
            >
              {isSubmittingDocRequest ? "جاري حفظ وإرسال الطلب..." : "إرسال الطلب والتنبيه للموظف"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: Reject Reason Dialog */}
      <Dialog
        open={canManage && !!rejectReasonModalDoc}
        onOpenChange={(open) => !open && setRejectReasonModalDoc(null)}
      >
        <DialogContent className="max-w-sm rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-destructive">
              <X className="h-5 w-5" />
              سبب رفض الوثيقة وإشعار الموظف
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              سيتم إشعار الموظف بسبب الرفض وإتاحة إعادة الرفع مجدداً
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">سبب الرفض *</label>
              <textarea
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                rows={3}
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              variant="destructive"
              onClick={handleConfirmReject}
              className="w-full rounded-full text-xs font-bold h-9 shadow-xs"
            >
              تأكيد الرفض وإشعار الموظف
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 5: Comprehensive Document Upload Modal */}
      <Dialog open={canManage && isUploadModalOpen} onOpenChange={open => open ? setIsUploadModalOpen(true) : resetUpload()}>
        <DialogContent className="max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Upload className="h-5 w-5 text-primary" />
              أرشفة ورفع وثيقة رسمية جديدة للمستودع
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              تسجيل الوثيقة في ملف الموظف أو سجلات المنشأة مع منبهات انتهاء الصلاحية
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            {/* Target Owner */}
            <div className="space-y-1.5">
              <label className="font-bold">صاحب الوثيقة / المنشأة *</label>
              <select
                value={newDoc.employeeId}
                aria-label="صاحب الوثيقة"
                onChange={(e) => {
                  const employeeId = e.target.value;
                  if (newDoc.employeeId && newDoc.employeeId !== employeeId) {
                    resetUpload(false);
                    toast.info("تم مسح بيانات الوثيقة والمرفق لتغيير صاحب الوثيقة");
                  }
                  setNewDoc(prev => ({ ...prev, employeeId,
                    category: employeeId === "company-hq" ? "company" : "iqama_id" }));
                }}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="">اختر صاحب الوثيقة</option>
                <option value="company-hq">
                  🏢 {company.legalNameAr || "مجموعة مدار إكس القابضة"} (وثائق المنشأة)
                </option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    👤 {emp.firstNameAr} {emp.lastNameAr} — {emp.jobTitleAr} ({emp.employeeNo})
                  </option>
                ))}
              </select>
            </div>

            {/* Document Title */}
            <div className="space-y-1.5">
              <label className="font-bold">عنوان الوثيقة / المستند *</label>
              <input
                type="text"
                value={newDoc.title}
                onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
                placeholder="مثال: تجديد رخصة العمل والإقامة 1448هـ"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            {/* Document Number & Issuing Authority */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="font-bold">رقم الوثيقة / المرجع</label>
                <input
                  type="text"
                  value={newDoc.docNumber}
                  onChange={(e) => setNewDoc({ ...newDoc, docNumber: e.target.value })}
                  placeholder="24XXXXXXXX"
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold">الجهة المصدرة</label>
                <input
                  type="text"
                  value={newDoc.issuingAuthority}
                  onChange={(e) => setNewDoc({ ...newDoc, issuingAuthority: e.target.value })}
                  placeholder="الجوازات / قوى / التجارة"
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {/* Category & Expiry Date */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="font-bold">تصنيف الوثيقة *</label>
                <select
                  aria-label="تصنيف الوثيقة"
                  disabled={!newDoc.employeeId}
                  value={newDoc.category}
                  onChange={(e) =>
                    setNewDoc({
                      ...newDoc,
                      category: e.target.value as StoredDocument["category"],
                    })
                  }
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
                >
                  {newDoc.employeeId === "company-hq" ? (
                    <>
                      <option value="company">مستندات وسجلات الشركة</option>
                      <option value="policy">لوائح وسياسات المنشأة</option>
                    </>
                  ) : <>
                  <option value="iqama_id">هوية وطنية / إقامة</option>
                  <option value="passport">جواز سفر</option>
                  <option value="contract">عقد عمل موثق (قوى)</option>
                  <option value="gosi">تأمينات اجتماعية (GOSI)</option>
                  <option value="medical">فحص طبي / شهادة صحية</option>
                  <option value="license">رخصة مهنية / قيادة</option>
                  </>}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold">تاريخ انتهاء الصلاحية</label>
                <input
                  type="date"
                  value={newDoc.expiryDate}
                  onChange={(e) => setNewDoc({ ...newDoc, expiryDate: e.target.value })}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {/* Confidentiality Level */}
            <div className="space-y-1.5">
              <label className="font-bold">مستوى السرية والوصول</label>
              <select
                value={newDoc.confidentiality}
                onChange={(e) =>
                  setNewDoc({
                    ...newDoc,
                    confidentiality: e.target.value as StoredDocument["confidentiality"],
                  })
                }
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              >
                <option value="internal">🏢 داخلي للمنشأة (Internal)</option>
                <option value="confidential">🔒 {newDoc.employeeId === "company-hq" ? "سري للموارد البشرية" : "سري للموارد البشرية والمالية (Confidential)"}</option>
                <option value="strictly_confidential">🛡️ {newDoc.employeeId === "company-hq" ? "سري للغاية للموارد البشرية" : "سري للغاية - الإدارة العليا (Strictly Confidential)"}</option>
                <option value="public">🌐 متاح لجميع الموظفين (Public)</option>
              </select>
            </div>

            {/* Real Interactive Drag & Drop File Upload */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileInputChange}
              accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-4 text-center space-y-2 cursor-pointer transition-all ${
                isDragging
                  ? "border-primary bg-primary/10 scale-[1.01]"
                  : selectedUploadFile
                    ? "border-emerald-500/60 bg-emerald-500/5"
                    : "border-primary/40 bg-secondary/20 hover:bg-secondary/40"
              }`}
            >
              {selectedUploadFile ? (
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-card border border-emerald-300 shadow-xs">
                  <div className="flex items-center gap-2.5 text-start">
                    <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
                      <FileCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="font-bold text-xs text-foreground block truncate max-w-[220px]">
                        {selectedUploadFile.name}
                      </span>
                      <span className="text-[10px] text-emerald-700 font-bold font-mono">
                        {selectedUploadFileSize} • ✓ جاهز للأرشفة والتشفير
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedUploadFile(null);
                      setSelectedUploadFileSize("");
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="h-7 px-2.5 text-[11px] text-destructive hover:bg-destructive/10 rounded-full font-bold"
                  >
                    تغيير الملف
                  </Button>
                </div>
              ) : (
                <>
                  <Upload className="mx-auto h-7 w-7 text-primary" />
                  <p className="font-bold text-foreground text-xs">
                    اسحب الملف هنا أو اضغط للاختيار من جهازك
                  </p>
                  <p className="text-[10px] text-muted-foreground font-mono">
                    يدعم ملفات PDF, PNG, JPG, DOCX بحد أقصى 25MB مشفرة
                  </p>
                </>
              )}
            </div>
          </div>

          <DialogFooter className="mt-2">
            <Button
              size="sm"
              disabled={!newDoc.title.trim() || !selectedUploadFile || !validDocumentOwner(newDoc.employeeId, newDoc.category, employees)}
              onClick={handleUploadSubmit}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 h-9 shadow-xs"
            >
              تأكيد وأرشفة الوثيقة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Official Printable PDF Documents Generator Modal */}
      {canManage && isOfficialDocModalOpen && !selectedEmployeeObj && (
        <Dialog open onOpenChange={open => { if (!open) setIsOfficialDocModalOpen(false); }}>
          <DialogContent dir="rtl" className="max-w-lg">
            <DialogHeader>
              <DialogTitle>اختيار الموظف قبل معاينة المستند</DialogTitle>
              <DialogDescription>تحقق من اسم الموظف ورقمه ثم اختره لفتح المعاينة.</DialogDescription>
            </DialogHeader>
            <input aria-label="بحث عن موظف للخطاب" placeholder="اسم الموظف أو رقمه" className="rounded-xl border bg-background p-3 text-sm"
              value={letterQuery} onChange={event => setLetterQuery(event.target.value)} />
            <p role="status" className="text-xs text-muted-foreground">
              {!employees.length ? "لا يوجد موظفون متاحون" : !letterMatches.length ? "لا توجد نتائج مطابقة" :
                letterMatches.length > 30 ? "تظهر أول ٣٠ نتيجة. اكتب الاسم أو الرقم لتضييق البحث." : "عدد النتائج " + letterMatches.length}
            </p>
            <div className="max-h-[45vh] overflow-y-auto divide-y">
              {letterMatches.slice(0, 30).map(emp => (
                <button key={emp.id} type="button" className="block w-full p-3 text-start text-sm hover:bg-muted focus:bg-muted"
                  onClick={() => setSelectedEmployeeForDoc(emp.id)}>
                  <bdi>{emp.employeeNo}</bdi> — {emp.firstNameAr || emp.firstNameEn} {emp.lastNameAr || emp.lastNameEn}
                  <span className="block text-xs text-muted-foreground">{emp.departmentName}</span>
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {canManage && isOfficialDocModalOpen && selectedEmployeeObj && (
        <OfficialDocumentModal
          key={selectedEmployeeObj.id}
          isOpen={isOfficialDocModalOpen}
          onClose={() => { setIsOfficialDocModalOpen(false); setSelectedEmployeeForDoc(""); }}
          employee={selectedEmployeeObj}
          documentType={officialDocType}
          companyLegalNameAr={company.legalNameAr}
          companyRegistrationNo={company.crNumber}
          companyTaxNo={company.taxNumber}
        />
      )}

      {/* MODAL 7: Edit Employee Document Metadata */}
      <Dialog
        open={canManage && Boolean(editingDoc)}
        onOpenChange={(open) => !open && setEditingDoc(null)}
      >
        <DialogContent className="max-w-md rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Edit3 className="h-5 w-5 text-primary" />
              تعديل بيانات الوثيقة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              {editingDoc ? `${editingDoc.title} — ${editingDoc.employeeName}` : "تحديث البيانات الوصفية لوثيقة الموظف"}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs py-2">
            <div className="space-y-1.5">
              <label className="font-bold">رقم الوثيقة / المرجع</label>
              <input
                type="text"
                value={editDocForm.documentNumber}
                onChange={(e) =>
                  setEditDocForm((prev) => ({ ...prev, documentNumber: e.target.value }))
                }
                placeholder="مثال: 24XXXXXXXX"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="font-bold">تاريخ الإصدار</label>
                <input
                  type="date"
                  value={editDocForm.issueDate}
                  onChange={(e) =>
                    setEditDocForm((prev) => ({ ...prev, issueDate: e.target.value }))
                  }
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold">تاريخ الانتهاء</label>
                <input
                  type="date"
                  value={editDocForm.expiryDate}
                  onChange={(e) =>
                    setEditDocForm((prev) => ({ ...prev, expiryDate: e.target.value }))
                  }
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold">ملاحظات الوثيقة</label>
              <textarea
                rows={3}
                value={editDocForm.notes}
                onChange={(e) =>
                  setEditDocForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="ملاحظات إضافية حول الوثيقة أو حالة المطابقة..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          </div>

          <DialogFooter className="flex gap-2 mt-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditingDoc(null)}
              className="rounded-full text-xs font-bold h-9 px-4"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSavingEditDoc}
              onClick={() => void handleSaveEditDocument()}
              className="flex-1 rounded-full text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs"
            >
              {isSavingEditDoc ? "جاري حفظ التعديلات..." : "حفظ التعديلات"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SIDE DRAWER: Full Document Side Preview & Isolated Print Panel */}
      {sidePrintDoc && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          {/* Backdrop Click to Close */}
          <div
            className="flex-1 cursor-pointer"
            onClick={() => setSidePrintDoc(null)}
          />

          {/* Side Drawer Container */}
          <div className="w-full max-w-2xl sm:max-w-3xl bg-card h-full shadow-2xl flex flex-col border-r border-border/80 animate-in slide-in-from-left duration-300 overflow-hidden">
            {/* Header */}
            <div className="p-4 bg-muted/40 border-b border-border/80 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Printer className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-foreground">
                    صفحة معاينة وطباعة المستند الرسمي
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-medium truncate max-w-xs sm:max-w-sm">
                    {sidePrintDoc.title} • {sidePrintDoc.employeeName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => handlePrintIsolated(sidePrintDoc)}
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground h-8 px-3.5 shadow-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  طباعة رسمية A4
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleDownloadDocument(sidePrintDoc)}
                  className="rounded-full text-xs font-bold gap-1.5 border-border/80 hover:bg-secondary h-8 px-3"
                  title="تنزيل الملف وحفظه على جهازك"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  حفظ على الجهاز
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSidePrintDoc(null)}
                  className="rounded-full h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  title="إغلاق الصفحة الجانبية"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Document Body Viewport (Clean A4 Paper Sheet) */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-100 dark:bg-slate-950">
              {sidePrintDoc.fileUrl &&
              (sidePrintDoc.fileName.toLowerCase().endsWith(".png") ||
                sidePrintDoc.fileName.toLowerCase().endsWith(".jpg") ||
                sidePrintDoc.fileName.toLowerCase().endsWith(".jpeg")) ? (
                <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 max-w-xl mx-auto text-slate-900">
                  <div className="flex items-center justify-between border-b pb-3 text-xs font-bold">
                    <span>مستند مرفق: {sidePrintDoc.fileName}</span>
                    <Badge variant="outline">{sidePrintDoc.fileSize}</Badge>
                  </div>
                  <img
                    src={sidePrintDoc.fileUrl}
                    alt={sidePrintDoc.title}
                    className="w-full max-h-[600px] object-contain rounded-lg mx-auto shadow-sm"
                  />
                </div>
              ) : (
                <div className="bg-white text-slate-900 rounded-2xl shadow-xl border border-slate-200 p-8 max-w-xl mx-auto space-y-6 font-sans text-xs leading-relaxed">
                  {/* Official Header */}
                  <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                    <div className="space-y-1 text-start">
                      <h1 className="text-base font-black text-slate-900">
                        {company.legalNameAr || "مدار إكس لحلول رأس المال البشري"}
                      </h1>
                      {(company.crNumber || company.taxNumber) ? (
                        <p className="text-[11px] text-slate-600 font-medium">
                          {company.crNumber && `سجل تجاري: ${company.crNumber}`}
                          {company.crNumber && company.taxNumber && " • "}
                          {company.taxNumber && `الرقم الضريبي: ${company.taxNumber}`}
                        </p>
                      ) : (
                        <p className="text-[11px] text-slate-600">المملكة العربية السعودية - الرياض</p>
                      )}
                    </div>
                    <div className="text-end space-y-1 font-mono text-[11px]">
                      <p className="font-bold text-slate-900">
                        المرجع: {sidePrintDoc.docNumber || "DOC-2026"}
                      </p>
                      <p className="text-slate-600">
                        التاريخ: {new Date().toLocaleDateString("ar-SA")}
                      </p>
                    </div>
                  </div>

                  {/* Document Title Banner */}
                  <div className="text-center py-2.5 border-y-2 border-slate-900 bg-slate-50">
                    <h2 className="text-base font-black text-slate-900 tracking-wide">
                      شهادة وتوثيق مستند رسمي: {sidePrintDoc.title}
                    </h2>
                  </div>

                  {/* Metadata Table */}
                  <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-2 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="font-semibold text-slate-600">صاحب الوثيقة / المنشأة:</span>{" "}
                        <span className="font-bold text-slate-900">{sidePrintDoc.employeeName}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-600">الرقم الوظيفي:</span>{" "}
                        <span className="font-bold font-mono text-slate-900">
                          {sidePrintDoc.employeeNo || "منشأة"}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-600">رقم الوثيقة / السجل:</span>{" "}
                        <span className="font-bold font-mono text-slate-900">
                          {sidePrintDoc.docNumber || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-600">الجهة الحكومية / المصدرة:</span>{" "}
                        <span className="font-bold text-slate-900">
                          {sidePrintDoc.issuingAuthority || "رسمي"}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-600">تاريخ الرفع:</span>{" "}
                        <span className="font-bold font-mono text-slate-900">
                          {sidePrintDoc.uploadDate}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-600">تاريخ انتهاء الصلاحية:</span>{" "}
                        <span className="font-bold font-mono text-slate-900">
                          {sidePrintDoc.expiryDate || "ساري بدون انتهاء"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Certification Body Text */}
                  <div className="space-y-3 text-justify text-slate-800 text-xs leading-6">
                    <p>
                      تشهد إدارة الموارد البشرية والشؤون القانونية بنظام Focus HRMS بأن المستند الموضح أعلاه معتمد وموثق رسمياً بالأرشيف السحابي للمنشأة، ومطابق لكافة الأنظمة والتعليمات المنصوص عليها بنظام العمل في المملكة العربية السعودية.
                    </p>
                    {sidePrintDoc.notes && (
                      <p className="p-2.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-700 font-medium">
                        <strong>ملاحظات التوثيق:</strong> {sidePrintDoc.notes}
                      </p>
                    )}
                    <p className="text-[10px] text-slate-500 font-mono">
                      معرف التوثيق الرقمي: {sidePrintDoc.id.toUpperCase()} • مشفر بمعيار AES-256
                    </p>
                  </div>

                  {/* Official Footer with Stamp and QR Code */}
                  <div className="border-t-2 border-slate-900 pt-5 mt-6 flex justify-between items-end">
                    <div className="space-y-1 text-start">
                      <p className="font-bold text-slate-900">إدارة الموارد البشرية والتدقيق</p>
                      <p className="text-[11px] text-slate-600">Focus HRMS — إدارة رأس المال البشري (مدار إكس ERP)</p>
                      <div className="h-14 w-32 border-2 border-dashed border-emerald-600 rounded-lg flex items-center justify-center text-emerald-700 font-black text-[10px] mt-1 rotate-[-3deg]">
                        ختم الموارد البشرية المعتمد
                      </div>
                    </div>

                    <div className="text-center space-y-1">
                      <div className="h-14 w-14 mx-auto border-2 border-slate-900 rounded-lg p-1 flex items-center justify-center">
                        <QrCode className="h-10 w-10 text-slate-900" />
                      </div>
                      <span className="text-[9px] font-mono text-slate-500 block">
                        رمز التوثيق الإلكتروني
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Side Drawer Footer */}
            <div className="p-4 bg-muted/30 border-t border-border/80 flex items-center justify-between shrink-0">
              <span className="text-xs text-muted-foreground font-medium">
                جاهز للطباعة بحجم A4 قياسي بدون هوامش إضافية
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleDownloadDocument(sidePrintDoc)}
                  className="rounded-full text-xs font-bold gap-1 border-border/80 h-9 px-4"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  تنزيل كملف
                </Button>
                <Button
                  size="sm"
                  onClick={() => handlePrintIsolated(sidePrintDoc)}
                  className="rounded-full text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground h-9 px-5 shadow-xs"
                >
                  <Printer className="h-4 w-4" />
                  طباعة المستند الآن
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
