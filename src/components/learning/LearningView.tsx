// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// PROMPT 29: PRODUCTION LEARNING, SKILLS, CERTIFICATIONS & TRAINING HUB
// src/components/learning/LearningView.tsx
// ============================================================================

import React, { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  GraduationCap,
  BookOpen,
  Calendar,
  Users,
  Award,
  ShieldCheck,
  AlertTriangle,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  ExternalLink,
  DollarSign,
  TrendingUp,
  RotateCcw,
  UserCheck,
  XCircle,
  FileText,
  Filter,
  Check,
  Settings,
  Download,
  Printer,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "../ui/card";
import { learningQueryKeys } from "../../lib/query/learning-query-keys";
import {
  fetchLearningKpis,
  fetchSkills,
  fetchSkillCategories,
  fetchLearningItems,
  fetchLearningPrograms,
  fetchTrainingSessions,
  fetchTrainingEnrollments,
  fetchCertificationsCatalog,
  fetchEmployeeCertifications,
  fetchTrainingProviders,
  fetchMandatoryRules,
  fetchEmployeeSkills,
  recordAttendanceAndCompletion,
  triggerMandatoryAssignment,
  triggerCertificationExpiryCheck,
} from "../../lib/data/learning-repository";
import type {
  TrainingSession,
  EmployeeCertification,
  LearningItem,
  Skill,
  TrainingEnrollment,
} from "../../lib/domains/learning";
import {
  evaluateSessionCapacity,
  evaluateCertificationExpiry,
  formatProficiencyLevel,
  calculateSkillGap,
} from "../../lib/domains/learning";
import { CreateCourseModal } from "./CreateCourseModal";
import { CreateSessionModal } from "./CreateSessionModal";
import { EnrollmentModal } from "./EnrollmentModal";
import { CreateSkillModal } from "./CreateSkillModal";
import { EmployeeCertificationModal } from "./EmployeeCertificationModal";
import { VerifyCertificateModal } from "./VerifyCertificateModal";
import { supabase } from "../../integrations/supabase/client";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import { useApp } from "../../lib/context/AppContext";
import { canManageLearning, canManageModule } from "../../lib/auth/permissions";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { renderPrintDocument, buildPrintTitle } from "../../lib/utils/print-window";

const SKILL_CATEGORY_LABELS: Record<string, string> = {
  technical: "تقني",
  functional: "تخصصي / وظيفي",
  behavioral: "سلوكي",
  leadership: "قيادي",
  digital: "رقمي",
  language: "لغوي",
  safety: "سلامة",
  compliance: "امتثال",
  core: "أساسي",
};

const EMPLOYEE_SKILL_STATUS_LABELS: Record<string, string> = {
  active: "نشط ومعتمد",
  pending_verification: "بانتظار الاعتماد",
  expired: "منتهي الصلاحية",
  superseded: "مُحدّث",
};

const SKILL_SOURCE_LABELS: Record<string, string> = {
  self_assessment: "تقييم ذاتي",
  manager_assessment: "تقييم المدير",
  formal_assessment: "تقييم رسمي",
  training_completion: "إكمال تدريب",
  certification: "شهادة مهنية",
  hr_validation: "اعتماد الموارد البشرية",
};

const ENROLLMENT_SOURCE_LABELS: Record<string, string> = {
  employee_request: "طلب موظف",
  manager_nomination: "ترشيح مدير",
  hr_assignment: "تكليف موارد بشرية",
  mandatory_assignment: "تدريب إلزامي",
  development_plan: "خطة تطوير",
  onboarding: "تهيئة موظف جديد",
};

const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  present: "حاضر",
  absent: "غائب",
  late: "متأخر",
  excused: "غائب بعذر",
  no_show: "لم يحضر",
};

const MANDATORY_TARGET_TYPE_LABELS: Record<string, string> = {
  all_employees: "جميع الموظفين",
  department: "إدارة محددة",
  job_position: "منصب وظيفي",
  new_hires: "الموظفون الجدد",
  role: "دور وظيفي",
  grade: "درجة وظيفية",
};

const CERTIFICATE_PRINT_CSS = `
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, sans-serif; font-variant-numeric: tabular-nums;
    direction: rtl;
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #0f172a;
  }
  .cert-company, .cert-title {
    font-family: "Inter", "Readex Pro", sans-serif;
  }
  .cert-sheet {
    width: 100%;
    min-height: 182mm;
    border: 6px double #0f766e;
    border-radius: 14px;
    padding: 28px 40px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    position: relative;
    background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
  }
  .cert-header {
    text-align: center;
    border-bottom: 1px solid #cbd5e1;
    padding-bottom: 16px;
  }
  .cert-company {
    font-size: 16px;
    font-weight: 800;
    color: #0f766e;
    margin-bottom: 6px;
  }
  .cert-badge {
    display: inline-block;
    padding: 4px 16px;
    border-radius: 999px;
    background: #ecfdf5;
    color: #047857;
    border: 1px solid #a7f3d0;
    font-size: 12px;
    font-weight: 700;
    margin-bottom: 10px;
  }
  .cert-title {
    font-size: 30px;
    font-weight: 900;
    color: #0f172a;
    margin: 4px 0 0;
  }
  .cert-body {
    text-align: center;
    padding: 22px 16px;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 12px;
  }
  .cert-intro {
    font-size: 15px;
    color: #475569;
  }
  .cert-recipient {
    font-size: 28px;
    font-weight: 900;
    color: #0f766e;
    margin: 4px 0;
  }
  .cert-course {
    font-size: 20px;
    font-weight: 800;
    color: #1e293b;
    padding: 10px 20px;
    border-radius: 10px;
    background: #f1f5f9;
    display: inline-block;
    margin: 6px auto;
  }
  .cert-meta {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 20px;
    margin-top: 12px;
    font-size: 13px;
    color: #334155;
  }
  .cert-meta-item {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 6px 14px;
  }
  .cert-footer {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-top: 1px solid #cbd5e1;
    padding-top: 18px;
    margin-top: 16px;
    font-size: 13px;
  }
  .cert-sig {
    text-align: center;
    min-width: 180px;
  }
  .cert-sig-line {
    border-top: 1px solid #64748b;
    margin-top: 34px;
    padding-top: 6px;
    font-weight: 700;
    color: #1e293b;
  }
  .cert-ref {
    text-align: center;
    font-size: 11px;
    color: #64748b;
  }
  @media print {
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

function sanitizeCsvText(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  return /^[=+\-@\t\r]/.test(s.trimStart()) ? `'${s}` : s;
}

interface LearningViewProps {
  companyId?: string;
}

export const LearningView: React.FC<LearningViewProps> = ({ companyId: propCompanyId }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { company, currentUser, currentRole } = useApp();
  const canManage = canManageModule(currentRole, "learning") && canManageLearning(currentRole);
  const companyId = propCompanyId || company?.id || "";
  const [activeTab, setActiveTab] = useState("overview");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [completionScores, setCompletionScores] = useState<Record<string, string>>({});

  // Modals state
  const [isCourseModalOpen, setIsCourseModalOpen] = useState(false);
  const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
  const [isCertModalOpen, setIsCertModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);

  const [selectedSession, setSelectedSession] = useState<TrainingSession | null>(null);
  const [selectedCert, setSelectedCert] = useState<EmployeeCertification | null>(null);

  // Tenant & User resolution (bound to active AppContext company & logged-in user)
  const [currentUserId, setCurrentUserId] = useState<string>(currentUser?.id || "");
  const [employees, setEmployees] = useState<Array<{ id: string; name: string; employeeNo?: string; departmentName?: string; jobTitle?: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    async function resolveContext() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!cancelled) {
        setCurrentUserId(user?.id || currentUser?.id || "");
      }

      if (!companyId) return;

      // Load active employees strictly scoped to active companyId
      const { data: emps } = await (supabase as any)
        .from("employees")
        .select("id, first_name_ar, last_name_ar, employee_no, departments(name_ar)")
        .eq("company_id", companyId)
        .eq("status", "active")
        .order("first_name_ar");

      if (!cancelled && emps) {
        setEmployees(
          emps.map((e: any) => ({
            id: e.id,
            name: `${e.first_name_ar || ""} ${e.last_name_ar || ""}`.trim(),
            employeeNo: e.employee_no,
            departmentName: e.departments?.name_ar,
          }))
        );
      }
    }
    resolveContext();
    return () => {
      cancelled = true;
    };
  }, [companyId, currentUser?.id]);

  // Queries
  const { data: kpis, isLoading: kpisLoading } = useQuery({
    queryKey: learningQueryKeys.kpis(companyId),
    queryFn: () => fetchLearningKpis(companyId),
    enabled: Boolean(companyId),
  });

  const { data: courses = [], isLoading: coursesLoading } = useQuery({
    queryKey: learningQueryKeys.courses.list(companyId),
    queryFn: () => fetchLearningItems(companyId),
    enabled: Boolean(companyId),
  });

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: learningQueryKeys.sessions.list(companyId),
    queryFn: () => fetchTrainingSessions(companyId),
    enabled: Boolean(companyId),
  });

  const { data: enrollments = [], isLoading: enrollmentsLoading } = useQuery({
    queryKey: learningQueryKeys.enrollments.list(companyId),
    queryFn: () => fetchTrainingEnrollments(companyId),
    enabled: Boolean(companyId),
  });

  const { data: skills = [], isLoading: skillsLoading } = useQuery({
    queryKey: learningQueryKeys.skills.list(companyId),
    queryFn: () => fetchSkills(companyId),
    enabled: Boolean(companyId),
  });

  const { data: employeeSkills = [] } = useQuery({
    queryKey: learningQueryKeys.skills.employeeSkills(companyId),
    queryFn: () => fetchEmployeeSkills(companyId),
    enabled: Boolean(companyId),
  });

  const { data: certCatalog = [] } = useQuery({
    queryKey: learningQueryKeys.certifications.catalog(companyId),
    queryFn: () => fetchCertificationsCatalog(companyId),
    enabled: Boolean(companyId),
  });

  const { data: employeeCerts = [], isLoading: certsLoading } = useQuery({
    queryKey: learningQueryKeys.certifications.employeeList(companyId),
    queryFn: () => fetchEmployeeCertifications(companyId),
    enabled: Boolean(companyId),
  });

  const { data: providers = [] } = useQuery({
    queryKey: learningQueryKeys.providers(companyId),
    queryFn: () => fetchTrainingProviders(companyId),
    enabled: Boolean(companyId),
  });

  const { data: mandatoryRules = [] } = useQuery({
    queryKey: learningQueryKeys.mandatoryRules(companyId),
    queryFn: () => fetchMandatoryRules(companyId),
    enabled: Boolean(companyId),
  });

  // Attendance update mutation
  const updateAttendanceMutation = useMutation({
    mutationFn: (vars: { enrollmentId: string; attendanceStatus: string; completionStatus: string; score?: number }) => {
      if (!canManage) {
        return Promise.resolve({ success: false, error: "غير مصرح لك بتحديث سجلات الحضور والإكمال." });
      }
      return recordAttendanceAndCompletion({
        companyId,
        enrollmentId: vars.enrollmentId,
        attendanceStatus: vars.attendanceStatus,
        completionStatus: vars.completionStatus,
        score: vars.score,
      });
    },
    onSuccess: (res) => {
      if (res.success) {
        toast.success("تم تحديث حالة الحضور والإكمال بنجاح");
        queryClient.invalidateQueries({ queryKey: learningQueryKeys.enrollments.list(companyId) });
        queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
      } else {
        toast.error(res.error || "فشل تحديث السجل");
      }
    },
  });

  const handleMarkCompleted = (enrollment: TrainingEnrollment) => {
    if (!canManage) {
      toast.error("غير مصرح لك بتحديث سجلات الحضور والإكمال.");
      return;
    }
    const rawInput = (
      completionScores[enrollment.id] ??
      (enrollment.score != null ? String(enrollment.score) : "")
    ).trim();

    let parsedScore: number | undefined;
    if (rawInput !== "") {
      const numeric = Number(rawInput);
      if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
        toast.error("يرجى إدخال درجة إكمال صحيحة بين 0 و 100");
        return;
      }
      parsedScore = numeric;
    }

    updateAttendanceMutation.mutate({
      enrollmentId: enrollment.id,
      attendanceStatus: "present",
      completionStatus: "completed",
      score: parsedScore,
    });
  };

  // Assign mandatory learning mutation
  const assignMandatoryMutation = useMutation({
    mutationFn: (ruleId: string) => {
      if (!canManage) {
        return Promise.resolve({ success: false, error: "غير مصرح لك بتشغيل الإسناد التلقائي للتدريب." });
      }
      return triggerMandatoryAssignment(companyId, ruleId);
    },
    onSuccess: (res) => {
      if (res.success) {
        toast.success(`تم إسناد التدريب الإلزامي بنجاح إلى ${res.assignedCount || 0} موظفاً`);
        queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
      } else {
        toast.error(res.error || "فشل إسناد التدريب الإلزامي");
      }
    },
  });

  // Expiry check mutation
  const checkExpiryMutation = useMutation({
    mutationFn: () => {
      if (!canManage) {
        return Promise.resolve({ success: false, processedCount: 0 });
      }
      return triggerCertificationExpiryCheck(companyId);
    },
    onSuccess: (res) => {
      if (res.success) {
        toast.success(`تم فحص الشهادات المهنية وإنشاء مهام التجديد (${res.processedCount || 0} شهادة)`);
        queryClient.invalidateQueries({ queryKey: learningQueryKeys.certifications.employeeList(companyId) });
        queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
      }
    },
  });

  // Filtered Courses
  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const matchSearch =
        c.titleAr.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.titleEn.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.code.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCat = categoryFilter === "all" || c.category === categoryFilter;
      return matchSearch && matchCat;
    });
  }, [courses, searchTerm, categoryFilter]);

  // Export Training Enrollments & Certifications to UTF-8 BOM CSV
  const handleExportLearningCsv = () => {
    const rows: Array<Record<string, string | number>> = [];

    enrollments.forEach((enr) => {
      rows.push({
        "نوع السجل": "تسجيل تدريبي",
        "الموظف": sanitizeCsvText(enr.employeeName || "—"),
        "الرقم الوظيفي": sanitizeCsvText(enr.employeeNo || "—"),
        "الدورة / الشهادة": sanitizeCsvText(enr.courseTitleAr || "—"),
        "الرمز / الرقم": sanitizeCsvText(enr.sessionCode || "—"),
        "الجهة / المصدر": ENROLLMENT_SOURCE_LABELS[enr.enrollmentSource] ?? enr.enrollmentSource,
        "حالة الحضور / الصلاحية": enr.attendanceStatus
          ? (ATTENDANCE_STATUS_LABELS[enr.attendanceStatus] ?? enr.attendanceStatus)
          : "قيد الانتظار",
        "حالة الإكمال / الاعتماد": enr.completionStatus === "completed" ? "مكتمل بنجاح" : "قيد الإنجاز",
        "الدرجة": enr.score != null ? `${enr.score}%` : "—",
        "تاريخ الإكمال / الانتهاء": sanitizeCsvText(enr.completionDate || "—"),
      });
    });

    employeeCerts.forEach((cert) => {
      const exp = evaluateCertificationExpiry(cert.expiryDate);
      const validityLabel =
        exp.status === "expired"
          ? "منتهية"
          : exp.status === "expiring"
          ? "قاربت على الانتهاء"
          : "سارية";
      rows.push({
        "نوع السجل": "شهادة مهنية",
        "الموظف": sanitizeCsvText(cert.employeeName || "—"),
        "الرقم الوظيفي": "—",
        "الدورة / الشهادة": sanitizeCsvText(cert.certificationNameAr || "—"),
        "الرمز / الرقم": sanitizeCsvText(cert.certificateNumber || "—"),
        "الجهة / المصدر": sanitizeCsvText(cert.issuer || "—"),
        "حالة الحضور / الصلاحية": validityLabel,
        "حالة الإكمال / الاعتماد": cert.verificationStatus === "verified" ? "معتمدة" : "قيد التدقيق",
        "الدرجة": "—",
        "تاريخ الإكمال / الانتهاء": sanitizeCsvText(cert.expiryDate || "دائمة"),
      });
    });

    if (rows.length === 0) {
      toast.info("لا توجد سجلات تدريب أو شهادات مهنية متاحة للتصدير حالياً");
      return;
    }

    const stamp = new Date().toISOString().split("T")[0];
    exportToCSV(`سجل_التدريب_والشهادات_${stamp}`, rows);
    toast.success(`تم تصدير ${rows.length} سجل من التدريب والشهادات (CSV) بنجاح`);
  };

  // Isolated A4 Completion Certificate Print using DOM-only renderPrintDocument
  const handlePrintCertificate = (payload: {
    employeeName: string;
    employeeNo?: string;
    titleAr: string;
    codeOrNumber?: string;
    dateLabel: string;
    dateValue: string;
    score?: number | null;
    issuer?: string;
    kind: "enrollment" | "certification";
  }) => {
    const printWindow = window.open("", "_blank", "width=1050,height=780");
    if (!printWindow) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام طباعة شهادة الإتمام");
      return;
    }

    try {
      const sheet = document.createElement("div");
      sheet.className = "cert-sheet";

      const header = document.createElement("div");
      header.className = "cert-header";

      const companyEl = document.createElement("div");
      companyEl.className = "cert-company";
      companyEl.textContent = company?.legalNameAr || company?.legalNameEn || "منصة الموارد البشرية";
      header.appendChild(companyEl);

      const badgeEl = document.createElement("div");
      badgeEl.className = "cert-badge";
      badgeEl.textContent =
        payload.kind === "certification" ? "وثيقة اعتماد شهادة مهنية" : "شهادة إتمام برنامج تدريبي";
      header.appendChild(badgeEl);

      const titleEl = document.createElement("h1");
      titleEl.className = "cert-title";
      titleEl.textContent = "شهادة إتمام وإنجاز";
      header.appendChild(titleEl);

      const body = document.createElement("div");
      body.className = "cert-body";

      const introEl = document.createElement("div");
      introEl.className = "cert-intro";
      introEl.textContent = "تشهد إدارة التعلم والتطوير والموارد البشرية بأن الموظف / الموظفة:";
      body.appendChild(introEl);

      const recipientEl = document.createElement("div");
      recipientEl.className = "cert-recipient";
      recipientEl.textContent = payload.employeeName || "—";
      body.appendChild(recipientEl);

      const subIntro = document.createElement("div");
      subIntro.className = "cert-intro";
      subIntro.textContent =
        payload.kind === "certification"
          ? "قد حصل واجتاز بنجاح متطلبات الشهادة المهنية المعتمدة:"
          : "قد أتمّ بنجاح كافة متطلبات البرنامج التدريبي:";
      body.appendChild(subIntro);

      const courseEl = document.createElement("div");
      courseEl.className = "cert-course";
      courseEl.textContent = payload.titleAr || "—";
      body.appendChild(courseEl);

      const meta = document.createElement("div");
      meta.className = "cert-meta";

      const metaPairs: Array<[string, string]> = [
        [payload.dateLabel, payload.dateValue],
      ];
      if (payload.employeeNo) {
        metaPairs.push(["الرقم الوظيفي", payload.employeeNo]);
      }
      if (payload.codeOrNumber) {
        metaPairs.push([
          payload.kind === "certification" ? "رقم الشهادة" : "رمز الجلسة",
          payload.codeOrNumber,
        ]);
      }
      if (payload.score != null) {
        metaPairs.push(["درجة الإكمال", `${payload.score}%`]);
      }
      if (payload.issuer) {
        metaPairs.push(["الجهة المانحة", payload.issuer]);
      }

      metaPairs.forEach(([label, value]) => {
        const item = document.createElement("div");
        item.className = "cert-meta-item";
        item.textContent = `${label}: ${value}`;
        meta.appendChild(item);
      });
      body.appendChild(meta);

      const footer = document.createElement("div");
      footer.className = "cert-footer";

      const sigRight = document.createElement("div");
      sigRight.className = "cert-sig";
      const sigRightLine = document.createElement("div");
      sigRightLine.className = "cert-sig-line";
      sigRightLine.textContent = "إدارة التعلم والتطوير والموارد البشرية";
      sigRight.appendChild(sigRightLine);

      const refCenter = document.createElement("div");
      refCenter.className = "cert-ref";
      refCenter.textContent = `تاريخ الإصدار: ${new Date().toLocaleDateString("ar-SA")}`;

      const sigLeft = document.createElement("div");
      sigLeft.className = "cert-sig";
      const sigLeftLine = document.createElement("div");
      sigLeftLine.className = "cert-sig-line";
      sigLeftLine.textContent = "الاعتماد التنفيذي / الختم الرسمي";
      sigLeft.appendChild(sigLeftLine);

      footer.appendChild(sigRight);
      footer.appendChild(refCenter);
      footer.appendChild(sigLeft);

      sheet.appendChild(header);
      sheet.appendChild(body);
      sheet.appendChild(footer);

      renderPrintDocument(printWindow.document, {
        title: buildPrintTitle("شهادة إتمام", payload.titleAr, payload.employeeName),
        css: CERTIFICATE_PRINT_CSS,
        body: sheet,
      });

      printWindow.focus();
      window.setTimeout(() => {
        try {
          printWindow.print();
        } catch {
          toast.error("تعذر فتح نافذة الطباعة التلقائية، يمكنك الطباعة مباشرة من النافذة المفتوحة.");
        }
      }, 250);
    } catch {
      printWindow.close();
      toast.error("تعذر تجهيز شهادة الإتمام للطباعة.");
    }
  };

  return (
    <div className="w-full min-w-0 space-y-6" dir="rtl">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary shadow-xs">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                  شاشة العمليات والجلسات التدريبية اليومية
                </span>
              </div>
              <h1 className="text-2xl font-black text-foreground tracking-tight">
                منظومة التعليم، المهارات والشهادات الاحترافية
              </h1>
              <p className="text-xs font-semibold text-muted-foreground mt-0.5">
                إدارة الخطط التعليمية، فجوات الكفاءة، الجلسات التدريبية وتراخيص الامتثال المهني
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportLearningCsv}
            className="gap-1.5 text-xs font-bold"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            تصدير سجل التدريب والشهادات CSV
          </Button>

          {canManage && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate({ to: "/setup?tab=learning_er_setup" as any })}
                className="gap-1.5 text-xs font-bold"
              >
                <Settings className="h-4 w-4 text-primary" />
                تهيئة التدريب الإلزامي ودليل المهارات
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => checkExpiryMutation.mutate()}
                disabled={checkExpiryMutation.isPending}
                className="gap-2 text-xs font-bold"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                تدقيق صلاحية الشهادات
              </Button>

              <Button
                size="sm"
                onClick={() => setIsCourseModalOpen(true)}
                className="gap-2 text-xs font-bold bg-primary text-primary-foreground shadow-xs"
              >
                <Plus className="h-4 w-4" />
                إضافة دورة تدريبية
              </Button>
            </>
          )}
        </div>
      </div>
      <CentralizedSetupRedirectBanner moduleId="learning" compact />

      {/* Main Tabs Hub */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-8 gap-1 p-1 bg-secondary/50 rounded-xl">
          <TabsTrigger value="overview" className="text-xs font-bold gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" />
            نظرة عامة
          </TabsTrigger>
          <TabsTrigger value="courses" className="text-xs font-bold gap-1.5">
            <BookOpen className="h-3.5 w-3.5" />
            دليل الدورات
          </TabsTrigger>
          <TabsTrigger value="sessions" className="text-xs font-bold gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            الجلسات التدريبية
          </TabsTrigger>
          <TabsTrigger value="enrollments" className="text-xs font-bold gap-1.5">
            <Users className="h-3.5 w-3.5" />
            التسجيل والحضور
          </TabsTrigger>
          <TabsTrigger value="skills" className="text-xs font-bold gap-1.5">
            <Award className="h-3.5 w-3.5" />
            دليل المهارات
          </TabsTrigger>
          <TabsTrigger value="gaps" className="text-xs font-bold gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            مصفوفة الفجوات
          </TabsTrigger>
          <TabsTrigger value="certifications" className="text-xs font-bold gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            الشهادات المهنية
          </TabsTrigger>
          <TabsTrigger value="mandatory" className="text-xs font-bold gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            التدريب الإلزامي
          </TabsTrigger>
        </TabsList>

        {/* 1. OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-6 focus:outline-none">
          {/* Governed KPIs Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">الدورات النشطة</span>
                <h4 className="text-xl font-black text-foreground mt-0.5 font-mono">
                  {kpis?.activeCourses ?? 0}
                </h4>
                <span className="text-[10px] text-primary font-bold">برنامج متاح</span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-primary">
                <BookOpen className="h-5 w-5" />
              </div>
            </div>

            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">الجلسات القادمة</span>
                <h4 className="text-xl font-black text-foreground mt-0.5 font-mono">
                  {kpis?.upcomingSessions ?? 0}
                </h4>
                <span className="text-[10px] text-purple-600 font-bold">جلسة مجدولة</span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-purple-600">
                <Calendar className="h-5 w-5" />
              </div>
            </div>

            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">إجمالي التسجيلات</span>
                <h4 className="text-xl font-black text-foreground mt-0.5 font-mono">
                  {kpis?.totalEnrollments ?? 0}
                </h4>
                <span className="text-[10px] text-blue-600 font-bold">
                  مكتمل: {kpis?.completedEnrollments ?? 0}
                </span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-blue-600">
                <Users className="h-5 w-5" />
              </div>
            </div>

            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">معدل الإكمال</span>
                <h4 className="text-xl font-black text-emerald-600 mt-0.5 font-mono">
                  {kpis?.completionRate ?? 0}%
                </h4>
                <span className="text-[10px] text-emerald-700 font-bold">إنجاز برامج</span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>

            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">شهادات قاربت الانتهاء</span>
                <h4 className="text-xl font-black text-amber-600 mt-0.5 font-mono">
                  {kpis?.expiringCertifications ?? 0}
                </h4>
                <span className="text-[10px] text-amber-700 font-bold">تتطلب التجديد</span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-amber-600">
                <ShieldCheck className="h-5 w-5" />
              </div>
            </div>

            <div className="classera-kpi-card p-4 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground">الاستثمار في التدريب</span>
                <h4 className="text-lg font-black text-foreground mt-0.5 font-mono">
                  {Number(kpis?.totalTrainingCost ?? 0).toLocaleString()} <span className="text-xs">ر.س</span>
                </h4>
                <span className="text-[10px] text-muted-foreground font-bold">التكلفة الإجمالية</span>
              </div>
              <div className="h-10 w-10 rounded-2xl bg-secondary flex items-center justify-center text-foreground">
                <DollarSign className="h-5 w-5" />
              </div>
            </div>
          </div>

          {/* Quick Actions & Recent Sessions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold flex items-center justify-between">
                  <span>الجلسات التدريبية المجدولة القادمة</span>
                  <Badge variant="outline" className="font-mono text-xs">
                    {sessions.length} جلسة
                  </Badge>
                </CardTitle>
                <CardDescription>
                  الجلسات المفتوحة للتسجيل مع توفر المقاعد والروابط
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {sessions.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    لا توجد جلسات تدريبية قادمة مجدولة حالياً
                  </div>
                ) : (
                  sessions.slice(0, 4).map((sess) => {
                    const cap = evaluateSessionCapacity(sess.capacity, sess.enrolledCount);
                    return (
                      <div
                        key={sess.id}
                        className="p-3 rounded-xl border bg-card flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold font-mono px-1.5 py-0.5 bg-secondary rounded text-primary">
                              {sess.sessionCode}
                            </span>
                            <h5 className="text-sm font-bold text-foreground">
                              {sess.courseTitleAr || "دورة تدريبية"}
                            </h5>
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3.5 w-3.5" />
                              {new Date(sess.startDate).toLocaleDateString("ar-SA")}
                            </span>
                            {sess.trainerName && (
                              <span className="flex items-center gap-1">
                                <UserCheck className="h-3.5 w-3.5" />
                                {sess.trainerName}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-left">
                            <span className="text-[11px] font-bold text-muted-foreground block">
                              {cap.isFull ? "مكتمل" : `متاح: ${cap.seatsRemaining}`}
                            </span>
                            <span className="text-xs font-mono font-bold text-foreground">
                              {sess.enrolledCount}/{sess.capacity}
                            </span>
                          </div>
                          {canManage && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedSession(sess);
                                setIsEnrollModalOpen(true);
                              }}
                              className="text-xs font-bold"
                            >
                              تسجيل
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold flex items-center justify-between">
                  <span>تنبيهات الامتثال وتجديد الشهادات المهنية</span>
                  <Badge variant="outline" className="font-mono text-xs text-amber-600">
                    {employeeCerts.filter((c) => c.status === "expiring" || c.status === "expired").length} تنبيه
                  </Badge>
                </CardTitle>
                <CardDescription>
                  الشهادات والتراخيص المهنية التي قاربت على الانتهاء وتتطلب التجديد
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {employeeCerts.filter((c) => c.status === "expiring" || c.status === "expired").length === 0 ? (
                  <div className="text-center py-8 text-sm text-emerald-600 font-bold flex flex-col items-center gap-2">
                    <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                    جميع الشهادات المهنية سارية وممتثلة بالكامل
                  </div>
                ) : (
                  employeeCerts
                    .filter((c) => c.status === "expiring" || c.status === "expired")
                    .slice(0, 4)
                    .map((cert) => (
                      <div
                        key={cert.id}
                        className="p-3 rounded-xl border border-amber-500/20 bg-amber-500/5 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-foreground">
                              {cert.certificationNameAr}
                            </span>
                            <Badge
                              variant={cert.status === "expired" ? "destructive" : "secondary"}
                              className="text-[10px]"
                            >
                              {cert.status === "expired" ? "منتهية" : "قاربت على الانتهاء"}
                            </Badge>
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-3">
                            <span>الموظف: {cert.employeeName}</span>
                            <span className="font-mono">الانتهاء: {cert.expiryDate}</span>
                          </div>
                        </div>

                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelectedCert(cert);
                              setIsVerifyModalOpen(true);
                            }}
                            className="text-xs font-bold"
                          >
                            تدقيق
                          </Button>
                        )}
                      </div>
                    ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 2. COURSES TAB */}
        <TabsContent value="courses" className="space-y-4 focus:outline-none">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="البحث باسم الدورة أو الرمز..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pr-9 text-xs"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-md border border-input bg-background px-3 py-2 text-xs shadow-xs"
              >
                <option value="all">جميع التصنيفات</option>
                <option value="functional">تخصصي / وظيفي</option>
                <option value="technical">تقني</option>
                <option value="leadership">قيادي</option>
                <option value="compliance">امتثال</option>
                <option value="safety">سلامة</option>
              </select>
            </div>

            {canManage && (
              <Button
                size="sm"
                onClick={() => setIsCourseModalOpen(true)}
                className="gap-2 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                إضافة برنامج تدريبي
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCourses.length === 0 ? (
              <div className="col-span-full text-center py-12 text-muted-foreground text-sm">
                لا توجد دورات تدريبية مطابقة لمعايير البحث
              </div>
            ) : (
              filteredCourses.map((course) => (
                <Card key={course.id} className="shadow-xs hover:border-primary/40 transition-colors">
                  <CardHeader className="pb-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-bold font-mono px-2 py-0.5 rounded bg-primary/10 text-primary">
                        {course.code}
                      </span>
                      {course.isMandatory && (
                        <Badge variant="destructive" className="text-[10px]">
                          إلزامي
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-base font-bold mt-1.5 leading-snug">
                      {course.titleAr}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {course.titleEn}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2 text-muted-foreground pt-1 border-t">
                      <div>
                        <span className="block text-[10px] font-bold">المدة:</span>
                        <span className="font-bold text-foreground">{course.durationHours} ساعة</span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold">طريقة التقديم:</span>
                        <span className="font-bold text-foreground">
                          {course.deliveryMethod === "virtual" ? "عن بعد" : "حضوري"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold">المزود:</span>
                        <span className="font-bold text-foreground">
                          {course.providerNameAr || "تدريب داخلي"}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold">التكلفة التقديرية:</span>
                        <span className="font-mono font-bold text-foreground">
                          {course.estimatedCost > 0 ? `${course.estimatedCost} ر.س` : "مجاني"}
                        </span>
                      </div>
                    </div>

                    {canManage && (
                      <div className="pt-2 flex items-center justify-between">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setIsSessionModalOpen(true);
                          }}
                          className="w-full text-xs font-bold gap-1.5"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          جدولة جلسة
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* 3. SESSIONS TAB */}
        <TabsContent value="sessions" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">جدول الجلسات التدريبية المفتوحة والقادمة</h3>
            {canManage && (
              <Button
                size="sm"
                onClick={() => setIsSessionModalOpen(true)}
                className="gap-2 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                جدولة جلسة جديدة
              </Button>
            )}
          </div>

          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 border-b">
                  <tr>
                    <th className="p-3 text-right font-bold">رمز الجلسة</th>
                  <th className="p-3 text-right font-bold">الدورة التدريبية</th>
                  <th className="p-3 text-right font-bold">المواعيد</th>
                  <th className="p-3 text-right font-bold">المدرب / القاعة</th>
                  <th className="p-3 text-center font-bold">المقاعد والسعة</th>
                  <th className="p-3 text-center font-bold">الحالة</th>
                  <th className="p-3 text-center font-bold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      لا توجد جلسات تدريبية حالياً
                    </td>
                  </tr>
                ) : (
                  sessions.map((sess) => {
                    const cap = evaluateSessionCapacity(sess.capacity, sess.enrolledCount);
                    return (
                      <tr key={sess.id} className="hover:bg-secondary/20">
                        <td className="p-3 font-mono font-bold text-primary">
                          {sess.sessionCode}
                        </td>
                        <td className="p-3 font-bold text-foreground">
                          {sess.courseTitleAr}
                        </td>
                        <td className="p-3 text-muted-foreground">
                          {new Date(sess.startDate).toLocaleDateString("ar-SA")}
                        </td>
                        <td className="p-3 text-muted-foreground">
                          {sess.trainerName || "—"} {sess.location ? `(${sess.location})` : ""}
                        </td>
                        <td className="p-3 text-center font-mono">
                          <span className={`font-bold ${cap.isFull ? "text-rose-600" : "text-emerald-600"}`}>
                            {sess.enrolledCount}
                          </span>
                          <span className="text-muted-foreground"> / {sess.capacity}</span>
                        </td>
                        <td className="p-3 text-center">
                          <Badge variant={cap.isFull ? "secondary" : "outline"}>
                            {cap.isFull ? "مكتمل" : "مفتوح"}
                          </Badge>
                        </td>
                        <td className="p-3 text-center">
                          {canManage ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedSession(sess);
                                setIsEnrollModalOpen(true);
                              }}
                              className="text-xs font-bold text-primary"
                            >
                              تسجيل موظف
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">—</span>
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
        </TabsContent>

        {/* 4. ENROLLMENTS & ATTENDANCE TAB */}
        <TabsContent value="enrollments" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">سجل التسجيل، الحضور وإكمال التدريب</h3>
          </div>

          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 border-b">
                  <tr>
                    <th className="p-3 text-right font-bold">الموظف</th>
                    <th className="p-3 text-right font-bold">الجلسة والدورة</th>
                  <th className="p-3 text-right font-bold">المصدر</th>
                  <th className="p-3 text-center font-bold">حالة الحضور</th>
                  <th className="p-3 text-center font-bold">النتيجة والإكمال</th>
                  <th className="p-3 text-center font-bold">تحديث الحضور</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {enrollments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      لا توجد تسجيلات حتى الآن
                    </td>
                  </tr>
                ) : (
                  enrollments.map((enr) => (
                    <tr key={enr.id} className="hover:bg-secondary/20">
                      <td className="p-3">
                        <div className="font-bold text-foreground">{enr.employeeName}</div>
                        <div className="text-[10px] text-muted-foreground font-mono">{enr.employeeNo}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-foreground">{enr.courseTitleAr}</div>
                        <div className="text-[10px] font-mono text-muted-foreground">{enr.sessionCode}</div>
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {ENROLLMENT_SOURCE_LABELS[enr.enrollmentSource] ?? enr.enrollmentSource}
                      </td>
                      <td className="p-3 text-center">
                        <Badge
                          variant={enr.attendanceStatus === "present" ? "default" : "outline"}
                          className="text-[10px]"
                        >
                          {enr.attendanceStatus
                            ? (ATTENDANCE_STATUS_LABELS[enr.attendanceStatus] ?? enr.attendanceStatus)
                            : "قيد الانتظار"}
                        </Badge>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Badge
                            variant={enr.completionStatus === "completed" ? "default" : "secondary"}
                            className="text-[10px]"
                          >
                            {enr.completionStatus === "completed" ? "مكتمل بنجاح" : "قيد الإنجاز"}
                          </Badge>
                          {enr.score != null && (
                            <span className="text-[10px] font-mono font-bold text-muted-foreground">
                              الدرجة: {enr.score}%
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {(enr.completionStatus === "completed" || enr.status === "completed") && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[10px] gap-1 text-primary border-primary/30 hover:bg-primary/10"
                              onClick={() =>
                                handlePrintCertificate({
                                  employeeName: enr.employeeName || "—",
                                  employeeNo: enr.employeeNo,
                                  titleAr: enr.courseTitleAr || "برنامج تدريبي",
                                  codeOrNumber: enr.sessionCode,
                                  dateLabel: "تاريخ الإكمال",
                                  dateValue: enr.completionDate
                                    ? new Date(enr.completionDate).toLocaleDateString("ar-SA")
                                    : new Date().toLocaleDateString("ar-SA"),
                                  score: enr.score,
                                  kind: "enrollment",
                                })
                              }
                            >
                              <Printer className="h-3 w-3" />
                              طباعة شهادة إتمام
                            </Button>
                          )}
                          {canManage ? (
                            <>
                              <Input
                                type="number"
                                min={0}
                                max={100}
                                step="0.5"
                                aria-label={`درجة الإكمال للموظف ${enr.employeeName || ""}`}
                                placeholder="الدرجة %"
                                value={
                                  completionScores[enr.id] ??
                                  (enr.score != null ? String(enr.score) : "")
                                }
                                onChange={(e) =>
                                  setCompletionScores((prev) => ({
                                    ...prev,
                                    [enr.id]: e.target.value,
                                  }))
                                }
                                className="h-7 w-20 text-[11px] font-mono text-center px-1.5"
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] gap-1 text-emerald-600 hover:text-emerald-700"
                                onClick={() => handleMarkCompleted(enr)}
                                disabled={updateAttendanceMutation.isPending}
                              >
                                <Check className="h-3 w-3" />
                                حضر واكتمل
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] gap-1 text-rose-600 hover:text-rose-700"
                                onClick={() =>
                                  updateAttendanceMutation.mutate({
                                    enrollmentId: enr.id,
                                    attendanceStatus: "absent",
                                    completionStatus: "failed",
                                  })
                                }
                                disabled={updateAttendanceMutation.isPending}
                              >
                                <XCircle className="h-3 w-3" />
                                غياب
                              </Button>
                            </>
                          ) : (
                            !(enr.completionStatus === "completed" || enr.status === "completed") && (
                              <span className="text-[11px] text-muted-foreground">للعرض فقط</span>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>
        </TabsContent>

        {/* 5. SKILLS CATALOG TAB */}
        <TabsContent value="skills" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">دليل المهارات التنظيمية المعتمدة</h3>
            {canManage && (
              <Button
                size="sm"
                onClick={() => setIsSkillModalOpen(true)}
                className="gap-2 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                إضافة مهارة جديدة
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {skills.map((skill) => (
              <Card key={skill.id} className="shadow-xs">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-secondary text-primary">
                      {skill.code}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {SKILL_CATEGORY_LABELS[skill.category] ?? skill.category}
                    </Badge>
                  </div>
                  <CardTitle className="text-base font-bold mt-1">
                    {skill.nameAr}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {skill.nameEn}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">
                  <p className="line-clamp-2">{skill.descriptionAr || "مهارة معيارية بالمنظمة"}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* 6. SKILL GAPS & MATRIX TAB */}
        <TabsContent value="gaps" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">مصفوفة مهارات الموظفين وفجوات الكفاءة</h3>
              <p className="text-xs text-muted-foreground">
                المقارنة بين المستوى المعتمد للموظف والمستوى المطلوب للمنصب
              </p>
            </div>
          </div>

          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 border-b">
                  <tr>
                    <th className="p-3 text-right font-bold">الموظف</th>
                    <th className="p-3 text-right font-bold">المهارة</th>
                  <th className="p-3 text-center font-bold">المستوى الذاتي</th>
                  <th className="p-3 text-center font-bold">المستوى المعتمد</th>
                  <th className="p-3 text-right font-bold">المصدر</th>
                  <th className="p-3 text-center font-bold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employeeSkills.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      لا توجد تقييمات مهارات مسجلة حتى الآن
                    </td>
                  </tr>
                ) : (
                  employeeSkills.map((es) => (
                    <tr key={es.id} className="hover:bg-secondary/20">
                      <td className="p-3 font-bold text-foreground">
                        {es.employeeName}
                      </td>
                      <td className="p-3">
                        <span className="font-bold text-foreground">{es.skillNameAr}</span>
                        <span className="block text-[10px] font-mono text-muted-foreground">{es.skillCode}</span>
                      </td>
                      <td className="p-3 text-center font-mono">
                        {es.selfReportedLevel ? `L${es.selfReportedLevel}` : "—"}
                      </td>
                      <td className="p-3 text-center font-mono font-bold text-primary">
                        L{es.currentProficiency}
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {SKILL_SOURCE_LABELS[es.source] ?? es.source}
                      </td>
                      <td className="p-3 text-center">
                        <Badge variant="outline" className="text-[10px]">
                          {EMPLOYEE_SKILL_STATUS_LABELS[es.status] ?? es.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            </div>
          </div>
        </TabsContent>

        {/* 7. CERTIFICATIONS TAB */}
        <TabsContent value="certifications" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">سجل الشهادات المهنية والرخص المهنية</h3>
              <p className="text-xs text-muted-foreground">
                التدقيق والاعتماد وتتبع صلاحية التراخيص المهنية
              </p>
            </div>
            {canManage && (
              <Button
                size="sm"
                onClick={() => setIsCertModalOpen(true)}
                className="gap-2 text-xs font-bold"
              >
                <Plus className="h-4 w-4" />
                تسجيل شهادة لموظف
              </Button>
            )}
          </div>

          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 border-b">
                  <tr>
                    <th className="p-3 text-right font-bold">الموظف</th>
                    <th className="p-3 text-right font-bold">الشهادة المهنية</th>
                  <th className="p-3 text-right font-bold">رقم الشهادة / الجهة</th>
                  <th className="p-3 text-right font-bold">تاريخ الانتهاء</th>
                  <th className="p-3 text-center font-bold">حالة الصلاحية</th>
                  <th className="p-3 text-center font-bold">حالة التدقيق</th>
                  <th className="p-3 text-center font-bold">الإجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {employeeCerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      لا توجد شهادات مهنية مسجلة
                    </td>
                  </tr>
                ) : (
                  employeeCerts.map((cert) => {
                    const exp = evaluateCertificationExpiry(cert.expiryDate);
                    return (
                      <tr key={cert.id} className="hover:bg-secondary/20">
                        <td className="p-3 font-bold text-foreground">
                          {cert.employeeName}
                        </td>
                        <td className="p-3 font-bold text-foreground">
                          {cert.certificationNameAr}
                        </td>
                        <td className="p-3">
                          <span className="font-mono font-bold block">{cert.certificateNumber}</span>
                          <span className="text-[10px] text-muted-foreground">{cert.issuer}</span>
                        </td>
                        <td className="p-3 font-mono text-muted-foreground">
                          {cert.expiryDate || "دائمة"}
                        </td>
                        <td className="p-3 text-center">
                          <Badge
                            variant={
                              exp.status === "expired"
                                ? "destructive"
                                : exp.status === "expiring"
                                ? "secondary"
                                : "outline"
                            }
                            className="text-[10px]"
                          >
                            {exp.status === "expired"
                              ? "منتهية"
                              : exp.status === "expiring"
                              ? "قاربت على الانتهاء"
                              : "سارية"}
                          </Badge>
                        </td>
                        <td className="p-3 text-center">
                          <Badge
                            variant={cert.verificationStatus === "verified" ? "default" : "outline"}
                            className="text-[10px]"
                          >
                            {cert.verificationStatus === "verified" ? "معتمدة" : "قيد التدقيق"}
                          </Badge>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {(cert.verificationStatus === "verified" || cert.status === "valid") && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handlePrintCertificate({
                                    employeeName: cert.employeeName || "—",
                                    titleAr: cert.certificationNameAr || "شهادة مهنية",
                                    codeOrNumber: cert.certificateNumber,
                                    dateLabel: "تاريخ الإصدار / الانتهاء",
                                    dateValue: cert.expiryDate
                                      ? `${cert.issueDate || "—"} حتى ${cert.expiryDate}`
                                      : cert.issueDate || "دائمة",
                                    issuer: cert.issuer,
                                    kind: "certification",
                                  })
                                }
                                className="h-7 text-[10px] gap-1 text-primary border-primary/30 hover:bg-primary/10"
                              >
                                <Printer className="h-3 w-3" />
                                طباعة شهادة إتمام
                              </Button>
                            )}
                            {canManage ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setSelectedCert(cert);
                                  setIsVerifyModalOpen(true);
                                }}
                                className="text-xs font-bold text-primary"
                              >
                                تدقيق
                              </Button>
                            ) : (
                              !(cert.verificationStatus === "verified" || cert.status === "valid") && (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        </TabsContent>

        {/* 8. MANDATORY LEARNING TAB */}
        <TabsContent value="mandatory" className="space-y-4 focus:outline-none">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">قواعد التدريب الإلزامي والامتثال</h3>
              <p className="text-xs text-muted-foreground">
                إسناد الدورات الإلزامية آلياً للفئات المستهدفة
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {mandatoryRules.map((rule) => (
              <Card key={rule.id} className="shadow-xs">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-bold">{rule.ruleNameAr}</CardTitle>
                    <Badge variant="destructive" className="text-[10px]">إلزامي</Badge>
                  </div>
                  <CardDescription className="text-xs">
                    الدورة: {rule.courseTitleAr}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2 text-muted-foreground">
                    <div>
                      <span className="block text-[10px] font-bold">الفئة المستهدفة:</span>
                      <span className="font-bold text-foreground">
                        {MANDATORY_TARGET_TYPE_LABELS[rule.targetType] ?? rule.targetType}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-bold">مهلة الإكمال:</span>
                      <span className="font-bold text-foreground">{rule.daysToComplete} يوماً</span>
                    </div>
                  </div>

                  {canManage && (
                    <Button
                      size="sm"
                      onClick={() => assignMandatoryMutation.mutate(rule.id)}
                      disabled={assignMandatoryMutation.isPending}
                      className="w-full text-xs font-bold gap-2"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      تشغيل الإسناد التلقائي للمستهدفين
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Modals */}
      {canManage && (
        <>
          <CreateCourseModal
            isOpen={isCourseModalOpen}
            onClose={() => setIsCourseModalOpen(false)}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.courses.list(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
            providers={providers}
          />

          <CreateSessionModal
            isOpen={isSessionModalOpen}
            onClose={() => setIsSessionModalOpen(false)}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.sessions.list(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
            courses={courses}
          />

          <EnrollmentModal
            isOpen={isEnrollModalOpen}
            onClose={() => {
              setIsEnrollModalOpen(false);
              setSelectedSession(null);
            }}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.sessions.list(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.enrollments.list(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
            session={selectedSession}
            employees={employees}
          />

          <CreateSkillModal
            isOpen={isSkillModalOpen}
            onClose={() => setIsSkillModalOpen(false)}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.skills.list(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
          />

          <EmployeeCertificationModal
            isOpen={isCertModalOpen}
            onClose={() => setIsCertModalOpen(false)}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.certifications.employeeList(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
            certificationsCatalog={certCatalog}
            employees={employees}
          />

          <VerifyCertificateModal
            isOpen={isVerifyModalOpen}
            onClose={() => {
              setIsVerifyModalOpen(false);
              setSelectedCert(null);
            }}
            onSuccess={() => {
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.certifications.employeeList(companyId) });
              queryClient.invalidateQueries({ queryKey: learningQueryKeys.kpis(companyId) });
            }}
            companyId={companyId}
            cert={selectedCert}
            currentUserId={currentUserId}
          />
        </>
      )}
    </div>
  );
};
