import React, { lazy, Suspense, useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Lock,
  Megaphone,
  MessageSquareHeart,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { useAuth } from "../../lib/auth/AuthContext";
import { canManageDocuments } from "../../lib/auth/permissions";
import {
  useCompanyDocs,
  useDocumentMutationBundle,
  useMyDocumentAcknowledgements,
  type CompanyDocRow,
} from "../../lib/data/documents-repository";
import { createSignedDownloadUrl } from "../../lib/storage/storage-service";
import type { ManagedAttachmentRef } from "../../lib/storage/storage-types";
import { ManagedAttachmentUploader, formatAttachmentSize } from "../shared/ManagedAttachmentUploader";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";

const EngagementView = lazy(() =>
  import("../engagement/EngagementView").then((m) => ({
    default: m.EngagementView,
  })),
);

const DEMO_CIRCULARS: CompanyDocRow[] = [
  {
    id: "demo-circ-1",
    titleAr: "تعميم ساعات الدوام الرسمي للفصل الدراسي الحالي",
    titleEn: "Official Working Hours Circular",
    descriptionAr:
      "اعتماد مواعيد الحضور والانصراف الرسمية لجميع الفروع التعليمية والإدارية مع الالتزام بتسجيل البصمة اليومية وتقديم الأذونات إلكترونياً.",
    category: "announcement",
    version: "v1.0",
    docState: "published",
    fileUrl: "",
    visibilityScope: "all",
    requiresAcknowledgment: true,
    acknowledgedCount: 412,
    effectiveDate: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString(),
  },
  {
    id: "demo-circ-2",
    titleAr: "تعميم ضوابط طلب الإجازات السنوية والاضطرارية",
    titleEn: "Annual & Emergency Leave Policy Circular",
    descriptionAr:
      "يرجى تقديم طلبات الإجازات السنوية قبل موعدها بمدة لا تقل عن 15 يوماً لضمان استقرار الخطط التشغيلية وتغطية المناوبات.",
    category: "announcement",
    version: "v2.0",
    docState: "published",
    fileUrl: "",
    visibilityScope: "all",
    requiresAcknowledgment: true,
    acknowledgedCount: 385,
    effectiveDate: new Date().toISOString().slice(0, 10),
    createdAt: new Date().toISOString(),
  },
];

const VISIBILITY_LABELS: Record<string, string> = {
  all: "جميع الموظفين والفروع",
  department: "إدارة محددة",
  subsidiary: "فرع / قطاع محدد",
  hr_only: "الموارد البشرية فقط",
};

interface SurveysAndCircularsPanelProps {
  defaultSubTab?: "circulars" | "surveys";
}

export const SurveysAndCircularsPanel: React.FC<SurveysAndCircularsPanelProps> = ({
  defaultSubTab = "circulars",
}) => {
  const { company, currentRole, currentUser, employees, orgUnits } = useApp();
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);
  const canIssueCirculars = canManageDocuments(currentRole);

  const [subTab, setSubTab] = useState<"circulars" | "surveys">(defaultSubTab);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft" | "requires_ack">("all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Demo fallback state when running outside live Supabase
  const [demoCirculars, setDemoCirculars] = useState<CompanyDocRow[]>(DEMO_CIRCULARS);
  const [demoAckIds, setDemoAckIds] = useState<string[]>([]);

  // Form state for new circular
  const [titleAr, setTitleAr] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [version, setVersion] = useState("v1.0");
  const [visibilityScope, setVisibilityScope] = useState<"all" | "department" | "hr_only">("all");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [requiresAcknowledgment, setRequiresAcknowledgment] = useState(true);
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState("");
  const [attachments, setAttachments] = useState<ManagedAttachmentRef[]>([]);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const { data: liveDocs = [], isLoading: loadingDocs } = useCompanyDocs(company?.id);
  const { data: liveMyAcks = [] } = useMyDocumentAcknowledgements(currentUser?.id);
  const { createCompanyCircular, publishCompanyDoc, acknowledgeCompanyDoc } =
    useDocumentMutationBundle();

  const circulars = useMemo(() => {
    if (!isLive) return demoCirculars;
    return liveDocs.filter((doc) => doc.category === "announcement");
  }, [isLive, liveDocs, demoCirculars]);

  const myAckSet = useMemo(
    () => new Set(isLive ? liveMyAcks : demoAckIds),
    [isLive, liveMyAcks, demoAckIds],
  );

  const filteredCirculars = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return circulars.filter((doc) => {
      if (statusFilter === "published" && doc.docState !== "published") return false;
      if (statusFilter === "draft" && doc.docState !== "draft") return false;
      if (statusFilter === "requires_ack" && !doc.requiresAcknowledgment) return false;
      if (!q) return true;
      return [doc.titleAr, doc.titleEn, doc.descriptionAr, doc.version]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [circulars, searchTerm, statusFilter]);

  const activeEmployeesCount = Math.max(
    employees.filter((e) => e.status !== "terminated").length,
    1,
  );

  const kpis = useMemo(() => {
    const total = circulars.length;
    const published = circulars.filter((c) => c.docState === "published").length;
    const requiresAck = circulars.filter((c) => c.requiresAcknowledgment).length;
    const totalAcks = circulars.reduce((sum, c) => sum + (c.acknowledgedCount || 0), 0);
    return { total, published, requiresAck, totalAcks };
  }, [circulars]);

  const resetForm = () => {
    setTitleAr("");
    setTitleEn("");
    setDescriptionAr("");
    setVersion("v1.0");
    setVisibilityScope("all");
    setDepartmentId("");
    setRequiresAcknowledgment(true);
    setPublishImmediately(true);
    setEffectiveDate(new Date().toISOString().slice(0, 10));
    setExpiryDate("");
    setAttachments([]);
  };

  const handleCreateCircular = async () => {
    if (!canIssueCirculars) {
      toast.error("لا تملك صلاحية إصدار التعاميم الإدارية");
      return;
    }
    if (!titleAr.trim()) {
      toast.error("يرجى إدخال عنوان التعميم الإداري");
      return;
    }
    if (visibilityScope === "department" && !departmentId) {
      toast.error("يرجى اختيار الإدارة المستهدفة");
      return;
    }

    const firstAttachment = attachments[0];

    try {
      if (isLive) {
        if (!company?.id) {
          toast.error("تعذر تحديد المنشأة النشطة");
          return;
        }
        await createCompanyCircular.mutateAsync({
          companyId: company.id,
          titleAr,
          titleEn,
          descriptionAr,
          version,
          visibilityScope,
          departmentId: visibilityScope === "department" ? departmentId : null,
          requiresAcknowledgment,
          publishImmediately,
          effectiveDate,
          expiryDate: expiryDate || null,
          fileId: firstAttachment?.fileId || null,
          fileUrl: firstAttachment?.storagePath || "",
          fileSize: firstAttachment ? formatAttachmentSize(firstAttachment.sizeBytes) : null,
        });
      } else {
        const created: CompanyDocRow = {
          id: `demo-circ-${Date.now()}`,
          companyId: company?.id,
          titleAr: titleAr.trim(),
          titleEn: (titleEn || titleAr).trim(),
          descriptionAr: descriptionAr.trim() || null,
          category: "announcement",
          version: version.trim() || "v1.0",
          docState: publishImmediately ? "published" : "draft",
          fileUrl: firstAttachment?.storagePath || "",
          fileId: firstAttachment?.fileId || null,
          fileSize: firstAttachment ? formatAttachmentSize(firstAttachment.sizeBytes) : null,
          visibilityScope,
          departmentId: visibilityScope === "department" ? departmentId : null,
          requiresAcknowledgment,
          acknowledgedCount: 0,
          effectiveDate,
          expiryDate: expiryDate || null,
          createdAt: new Date().toISOString(),
        };
        setDemoCirculars((prev) => [created, ...prev]);
      }

      toast.success(
        publishImmediately
          ? "تم إصدار ونشر التعميم الإداري بنجاح"
          : "تم حفظ التعميم الإداري كمسودة للمراجعة قبل النشر",
      );
      resetForm();
      setIsCreateOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر حفظ التعميم الإداري");
    }
  };

  const handlePublishDraft = async (doc: CompanyDocRow) => {
    if (!canIssueCirculars) {
      toast.error("لا تملك صلاحية نشر التعاميم");
      return;
    }
    setBusyDocId(doc.id);
    try {
      if (isLive) {
        await publishCompanyDoc.mutateAsync({ docId: doc.id });
      } else {
        setDemoCirculars((prev) =>
          prev.map((c) => (c.id === doc.id ? { ...c, docState: "published" } : c)),
        );
      }
      toast.success(`تم نشر التعميم «${doc.titleAr}» بنجاح`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر نشر التعميم");
    } finally {
      setBusyDocId(null);
    }
  };

  const handleAcknowledge = async (doc: CompanyDocRow) => {
    if (!currentUser?.id) {
      toast.error("لا يوجد ملف موظف مرتبط بحسابك لتسجيل الإقرار");
      return;
    }
    if (myAckSet.has(doc.id)) return;
    setBusyDocId(doc.id);
    try {
      if (isLive) {
        await acknowledgeCompanyDoc.mutateAsync({
          documentId: doc.id,
          employeeId: currentUser.id,
          version: doc.version,
        });
      } else {
        setDemoAckIds((prev) => [...prev, doc.id]);
        setDemoCirculars((prev) =>
          prev.map((c) =>
            c.id === doc.id ? { ...c, acknowledgedCount: (c.acknowledgedCount || 0) + 1 } : c,
          ),
        );
      }
      toast.success("تم تسجيل إقرارك بالاطلاع على التعميم بنجاح");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر تسجيل الإقرار");
    } finally {
      setBusyDocId(null);
    }
  };

  const handleOpenSignedAttachment = async (doc: CompanyDocRow, download: boolean) => {
    if (!doc.fileUrl) return;
    setBusyDocId(doc.id);
    try {
      const signed = await createSignedDownloadUrl("company-documents", doc.fileUrl, {
        expiresInSeconds: 60,
        download,
      });
      window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذر فتح مرفق التعميم المؤمّن");
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <div className="space-y-5" dir="rtl" data-testid="surveys-and-circulars-panel">
      {/* Unified Sub-Tab Bar */}
      <div className="rounded-3xl border border-border/80 bg-card p-3 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl bg-muted/40 p-1 border border-border/60">
          <button
            type="button"
            data-testid="subtab-circulars"
            onClick={() => setSubTab("circulars")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition-all cursor-pointer ${
              subTab === "circulars"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-card"
            }`}
          >
            <Megaphone className="h-4 w-4" aria-hidden="true" />
            <span>التعاميم الإدارية وإقرارات القراءة</span>
            <Badge
              variant="secondary"
              className={`rounded-full px-2 py-0 text-[10px] font-black ${
                subTab === "circulars" ? "bg-white/20 text-white border-0" : ""
              }`}
            >
              {circulars.length}
            </Badge>
          </button>

          <button
            type="button"
            data-testid="subtab-surveys"
            onClick={() => setSubTab("surveys")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition-all cursor-pointer ${
              subTab === "surveys"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-card"
            }`}
          >
            <MessageSquareHeart className="h-4 w-4" aria-hidden="true" />
            <span>الاستبيانات واستطلاعات النبض</span>
          </button>
        </div>

        {subTab === "circulars" && canIssueCirculars && (
          <Button
            size="sm"
            data-testid="btn-create-circular"
            onClick={() => setIsCreateOpen(true)}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            إصدار تعميم إداري جديد
          </Button>
        )}
      </div>

      {subTab === "circulars" ? (
        <div className="space-y-4">
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-muted-foreground">إجمالي التعاميم</div>
              <div className="text-2xl font-black text-foreground mt-1 tabular-nums">{kpis.total}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">في سجل المنشأة المحمي بـ RLS</div>
            </div>
            <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-muted-foreground">منشورة وفعّالة</div>
              <div className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">
                {kpis.published}
              </div>
              <div className="text-[10px] text-muted-foreground mt-0.5">متاحة للموظفين حسب النطاق</div>
            </div>
            <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-muted-foreground">تتطلب إقرار قراءة</div>
              <div className="text-2xl font-black text-primary mt-1 tabular-nums">
                {kpis.requiresAck}
              </div>
              <div className="text-[10px] text-muted-foreground mt-0.5">توثيق إلزامي بالاطلاع</div>
            </div>
            <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
              <div className="text-[11px] font-bold text-muted-foreground">إجمالي الإقرارات الموثّقة</div>
              <div className="text-2xl font-black text-indigo-600 mt-1 tabular-nums">
                {kpis.totalAcks}
              </div>
              <div className="text-[10px] text-muted-foreground mt-0.5">محتسبة تلقائياً على الخادم</div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="rounded-2xl border border-border/80 bg-card p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ابحث في عنوان التعميم أو نصه أو رقم الإصدار..."
                className="ps-9 rounded-full h-9 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: "الكل" },
                  { id: "published", label: "منشور" },
                  { id: "draft", label: "مسودة" },
                  { id: "requires_ack", label: "يتطلب إقرار" },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setStatusFilter(flt.id)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    statusFilter === flt.id
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/50 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Circulars List */}
          {loadingDocs ? (
            <div className="rounded-3xl border border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
              جارٍ تحميل التعاميم الإدارية…
            </div>
          ) : filteredCirculars.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Megaphone className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-foreground">لا توجد تعاميم إدارية مطابقة</h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  أصدر أول تعميم إداري رسمي لتوجيه جميع الفروع أو إدارة محددة مع تتبع فوري لإقرارات القراءة.
                </p>
              </div>
              {canIssueCirculars && (
                <Button
                  size="sm"
                  onClick={() => setIsCreateOpen(true)}
                  className="rounded-full text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  إصدار تعميم جديد الآن
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCirculars.map((doc) => {
                const ackPct = Math.min(
                  100,
                  Math.round(((doc.acknowledgedCount || 0) / activeEmployeesCount) * 100),
                );
                const alreadyAck = myAckSet.has(doc.id);
                const isBusy = busyDocId === doc.id;

                return (
                  <article
                    key={doc.id}
                    className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge
                            variant="outline"
                            className={`rounded-full text-[10px] font-bold ${
                              doc.docState === "published"
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
                            }`}
                          >
                            {doc.docState === "published" ? "منشور وفعّال" : "مسودة داخلية"}
                          </Badge>
                          <Badge variant="secondary" className="rounded-full text-[10px] font-mono">
                            {doc.version || "v1.0"}
                          </Badge>
                          <Badge variant="outline" className="rounded-full text-[10px] gap-1">
                            {doc.visibilityScope === "hr_only" ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <Users className="h-3 w-3" />
                            )}
                            {VISIBILITY_LABELS[doc.visibilityScope] || doc.visibilityScope}
                          </Badge>
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {doc.effectiveDate || doc.createdAt.slice(0, 10)}
                        </span>
                      </div>

                      <h3 className="text-sm font-black text-foreground leading-snug">
                        {doc.titleAr}
                      </h3>

                      {doc.descriptionAr && (
                        <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                          {doc.descriptionAr}
                        </p>
                      )}

                      {doc.requiresAcknowledgment && (
                        <div className="rounded-2xl border border-border/60 bg-muted/30 p-3 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-muted-foreground flex items-center gap-1.5">
                              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                              نسبة إقرار القراءة
                            </span>
                            <span className="font-mono text-foreground">
                              {doc.acknowledgedCount} / {activeEmployeesCount} ({ackPct}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary transition-all duration-300"
                              style={{ width: `${ackPct}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/60">
                      <div className="flex items-center gap-1.5">
                        {doc.fileUrl && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              onClick={() => void handleOpenSignedAttachment(doc, false)}
                              className="rounded-full h-8 text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              معاينة المرفق
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy}
                              onClick={() => void handleOpenSignedAttachment(doc, true)}
                              className="rounded-full h-8 text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              تحميل
                            </Button>
                          </>
                        )}
                        {!doc.fileUrl && (
                          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5" />
                            تعميم نصّي مباشر
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {doc.docState === "draft" && canIssueCirculars && (
                          <Button
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handlePublishDraft(doc)}
                            className="rounded-full h-8 text-[11px] font-bold gap-1 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            نشر التعميم
                          </Button>
                        )}
                        {doc.docState === "published" && doc.requiresAcknowledgment && (
                          alreadyAck ? (
                            <Badge className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 h-8 px-3 text-[11px] font-bold gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              تم الإقرار بالاطلاع
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              onClick={() => void handleAcknowledge(doc)}
                              className="rounded-full h-8 text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              إقرار بالاطلاع
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <Suspense
          fallback={
            <div className="rounded-3xl border border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
              جارٍ تحميل منظومة الاستبيانات واستطلاعات النبض…
            </div>
          }
        >
          <EngagementView companyId={company?.id} />
        </Suspense>
      )}

      {/* Create Circular Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-xl rounded-3xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-primary" />
              إصدار تعميم إداري جديد
            </DialogTitle>
            <DialogDescription className="text-xs">
              يُحفظ التعميم داخل سجل المنشأة المحمي بصلاحيات الشركة، مع تتبع فوري لإقرارات القراءة.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2 max-h-[68vh] overflow-y-auto px-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">عنوان التعميم (عربي) *</label>
                <Input
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                  placeholder="مثال: تعميم ضوابط الدوام الرسمي"
                  className="rounded-xl text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">العنوان بالإنجليزية (اختياري)</label>
                <Input
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="Official Circular Title"
                  className="rounded-xl text-xs"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">نص التعميم والتوجيهات</label>
              <textarea
                value={descriptionAr}
                onChange={(e) => setDescriptionAr(e.target.value)}
                rows={4}
                placeholder="اكتب نص التعميم الإداري، التاريخ التنفيذي، والتعليمات المطلوب الالتزام بها..."
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">نطاق الإتاحة</label>
                <select
                  value={visibilityScope}
                  onChange={(e) =>
                    setVisibilityScope(e.target.value as "all" | "department" | "hr_only")
                  }
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                >
                  <option value="all">جميع الموظفين والفروع</option>
                  <option value="department">إدارة محددة</option>
                  <option value="hr_only">الموارد البشرية فقط (سري)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">تاريخ السريان</label>
                <Input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="rounded-xl text-xs h-9"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">رقم الإصدار</label>
                <Input
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="v1.0"
                  className="rounded-xl text-xs h-9 font-mono"
                />
              </div>
            </div>

            {visibilityScope === "department" && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">اختر الإدارة المستهدفة *</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full h-9 rounded-xl border border-input bg-background px-3 text-xs font-semibold"
                >
                  <option value="">— اختر الإدارة —</option>
                  {orgUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.nameAr || unit.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2 rounded-2xl border border-border/70 bg-muted/30 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiresAcknowledgment}
                  onChange={(e) => setRequiresAcknowledgment(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="text-xs font-bold text-foreground">يتطلب إقرار قراءة من الموظفين</span>
              </label>

              <label className="flex items-center gap-2 rounded-2xl border border-border/70 bg-muted/30 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishImmediately}
                  onChange={(e) => setPublishImmediately(e.target.checked)}
                  className="h-4 w-4 rounded accent-primary"
                />
                <span className="text-xs font-bold text-foreground">نشر فوري للمستهدفين</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">تاريخ انتهاء التعميم (اختياري)</label>
              <Input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="rounded-xl text-xs h-9"
              />
            </div>

            <ManagedAttachmentUploader
              bucket="company-documents"
              entityType="company_circular"
              companyId={company?.id}
              employeeId={currentUser?.id}
              requestType="circular"
              attachments={attachments}
              onChange={setAttachments}
              multiple={false}
              maxFiles={1}
              label="مرفق التعميم الرسمي PDF / صورة (اختياري)"
              helperText="يُرفع الملف مباشرةً إلى خزينة المستندات الخاصة المحمية بروابط موقّتة دون أي روابط خارجية."
              testId="circular-attachment-uploader"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateOpen(false)}
              className="rounded-full text-xs font-bold cursor-pointer"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              disabled={createCompanyCircular.isPending}
              onClick={() => void handleCreateCircular()}
              className="rounded-full text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {createCompanyCircular.isPending
                ? "جارٍ الحفظ..."
                : publishImmediately
                  ? "اعتماد ونشر التعميم"
                  : "حفظ كمسودة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
