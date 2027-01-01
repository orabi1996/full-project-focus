import { assetConflict } from "../../lib/utils/entry-checks";
import React, { useState } from "react";
import { CentralizedSetupRedirectBanner } from "../setup/CentralizedSetupRedirectBanner";
import { useApp } from "../../lib/context/AppContext";
import { canAccessSetup, canManageModule } from "../../lib/auth/permissions";
import type { HardwareAsset, CompanyDocument } from "../../types";
import { toast } from "sonner";
import { IconSymbol } from "../ui/IconSymbol";
import {
  Package,
  FileText,
  Laptop,
  CheckCircle2,
  AlertCircle,
  Download,
  Plus,
  Shield,
  Upload,
  Settings,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../ui/dialog";
import { ManagedAttachmentUploader } from "../shared/ManagedAttachmentUploader";
import type { ManagedAttachmentRef } from "../../lib/storage/storage-types";

export const AssetsView: React.FC = () => {
  const navigate = useNavigate();
  const {
    company,
    currentUser,
    assets,
    companyDocs,
    employees,
    addAsset,
    addCompanyDocument,
    acknowledgeDocument,
    openEmployeeProfile,
    currentRole,
    language,
    t,
  } = useApp();
  const canManage = canManageModule(currentRole, "assets");
  const [activeTab, setActiveTab] = useState("assets");

  // Modals state
  const [isAddAssetOpen, setIsAddAssetOpen] = useState(false);
  const [isAddDocOpen, setIsAddDocOpen] = useState(false);

  // Asset Form State
  const [assetName, setAssetName] = useState("");
  const [assetCategory, setAssetCategory] = useState<HardwareAsset["category"]>("laptop");
  const [assetSerial, setAssetSerial] = useState("");
  const [assetTag, setAssetTag] = useState("");
  const [assignedEmpId, setAssignedEmpId] = useState("");

  // Doc Form State
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState<CompanyDocument["category"]>("policy");
  const [docAttachments, setDocAttachments] = useState<ManagedAttachmentRef[]>([]);

  const [isSubmittingAsset, setIsSubmittingAsset] = useState(false);
  const [isSubmittingDoc, setIsSubmittingDoc] = useState(false);
  const [acknowledgingDocId, setAcknowledgingDocId] = useState<string | null>(null);

  const duplicate = assetConflict(assets, assetTag, assetSerial);
  const assetReady = !!assetName.trim() && !!assetTag.trim() && !!assetSerial.trim() && !duplicate
    && (!assignedEmpId || employees.some(e => e.id === assignedEmpId));
  const handleCreateAsset = async () => {
    if (!assetReady) return;
    if (!assetName.trim()) {
      toast.error("يرجى كتابة اسم العهدة / الجهاز");
      return;
    }
    if (!assetTag.trim()) {
      toast.error("يرجى إدخال رمز الأصل (Asset Tag) — مثال: TAG-2026-001");
      return;
    }
    if (!assetSerial.trim()) {
      toast.error("يرجى إدخال الرقم التسلسلي للجهاز");
      return;
    }
    if (isSubmittingAsset) return;
    setIsSubmittingAsset(true);

    try {
      const emp = employees.find((e) => e.id === assignedEmpId);
      const ok = await addAsset({
        assetTag: assetTag.trim(),
        nameAr: assetName.trim(),
        nameEn: assetName.trim(),
        category: assetCategory,
        serialNumber: assetSerial.trim(),
        assignedToEmployeeId: emp?.id,
        assignedToEmployeeName: emp ? `${emp.firstNameAr} ${emp.lastNameAr}` : undefined,
        status: emp ? "assigned" : "available",
        assignedDate: emp ? new Date().toISOString().split("T")[0] : undefined,
      });
      if (ok) {
        toast.success(`تم تسجيل العهدة (${assetName}) بنجاح!`);
        setIsAddAssetOpen(false);
        setAssetName("");
        setAssetTag("");
        setAssetSerial("");
        setAssignedEmpId("");
      }
    } finally {
      setIsSubmittingAsset(false);
    }
  };

  const handleCreateDoc = async () => {
    if (!docTitle.trim()) {
      toast.error("يرجى كتابة عنوان الوثيقة");
      return;
    }
    if (isSubmittingDoc) return;
    setIsSubmittingDoc(true);

    try {
      const ok = await addCompanyDocument({
        titleAr: docTitle.trim(),
        titleEn: docTitle.trim(),
        category: docCategory,
        version: "v1.0",
        fileUrl: docAttachments[0]?.storagePath || "",
        fileId: docAttachments[0]?.fileId || undefined,
        requiresAcknowledgment: true,
        visibilityScope: "all",
      });
      if (ok) {
        toast.success(`تم نشر الوثيقة (${docTitle}) وإتاحتها لجميع الموظفين لتأكيد القراءة!`);
        setIsAddDocOpen(false);
        setDocTitle("");
        setDocAttachments([]);
      }
    } finally {
      setIsSubmittingDoc(false);
    }
  };

  const handleAcknowledgeDoc = async (docId: string) => {
    if (acknowledgingDocId) return;
    setAcknowledgingDocId(docId);
    try {
      const ok = await acknowledgeDocument(docId);
      if (ok) {
        toast.success("تم تسجيل إقرارك بالاطلاع على اللائحة بنجاح");
      }
    } finally {
      setAcknowledgingDocId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="classera-page-header">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
              <IconSymbol name="devices" source="material" filled size={16} />
              إدارة الأصول واللوائح
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
              شاشة العمليات وسجل العهد المسلمة
            </span>
          </div>
          <h1 className="text-2xl font-black text-foreground mt-2">
            {t.assets.catalog} ومستندات المنشأة
          </h1>
          <p className="text-xs text-muted-foreground font-medium mt-1">
            إدارة عهد الموظفين والأجهزة، تتبع إخلاء الطرف، واللوائح الداخلية وإقرارات الموظفين
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button
            data-testid="assets-documents-bridge-btn"
            onClick={() => navigate({ to: "/documents" as any })}
            variant="outline"
            size="sm"
            className="rounded-full font-bold text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10 h-10 px-4 shadow-xs"
          >
            <FileText className="h-4 w-4 text-primary" />
            مكتبة اللوائح والسياسات (/documents)
          </Button>
          {canAccessSetup(currentRole) && (
            <Button
              onClick={() => navigate({ to: "/regulations-setup" as any, search: { screen: "assets_docs_setup" } as any })}
              variant="outline"
              size="sm"
              className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs"
            >
              <Settings className="h-4 w-4 text-primary" />
              تهيئة اللوائح وتصنيفات العهد
            </Button>
          )}
          {canManage && (
            <>
              <Button
                onClick={() => setIsAddAssetOpen(true)}
                size="sm"
                className="classera-btn-primary h-10 px-5 text-xs gap-1.5"
              >
                <Plus className="h-4 w-4" />
                تسجيل عهدة جديدة
              </Button>
              <Button
                onClick={() => setIsAddDocOpen(true)}
                variant="outline"
                size="sm"
                className="rounded-full font-bold text-xs gap-1.5 border-border/80 hover:bg-secondary h-10 px-4 shadow-xs"
              >
                <Plus className="h-4 w-4 text-primary" />
                نشر لائحة / وثيقة جديدة
              </Button>
            </>
          )}
        </div>
      </div>
      <CentralizedSetupRedirectBanner moduleId="assets" compact />

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="classera-tabs-strip w-auto max-w-md">
          <TabsTrigger value="assets" className="rounded-full text-xs font-bold py-2.5 px-4 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-sm">
            {t.assets.catalog} ({assets.length})
          </TabsTrigger>
          <TabsTrigger value="docs" className="rounded-full text-xs font-bold py-2.5 px-4 data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-sm">
            {t.assets.companyDocs} ({companyDocs.length})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Hardware Assets */}
        <TabsContent value="assets" className="space-y-4 pt-4">
          {/* Physical Custody & Offboarding Clearance Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-border/80 bg-card p-3.5 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-muted-foreground block">إجمالي العهد المسجلة</span>
                <span className="text-lg font-black font-mono text-foreground">{assets.length}</span>
              </div>
              <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Package className="h-4 w-4" />
              </div>
            </div>
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300 block">
                  عهد مسندة تتطلب إخلاء طرف
                </span>
                <span className="text-lg font-black font-mono text-amber-700 dark:text-amber-300">
                  {assets.filter((a) => a.status === "assigned").length}
                </span>
              </div>
              <div className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
                <AlertCircle className="h-4 w-4" />
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 shadow-xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 block">
                  عهد مخلاة ومتاحة بالمستودع
                </span>
                <span className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-300">
                  {assets.filter((a) => a.status !== "assigned").length}
                </span>
              </div>
              <div className="h-9 w-9 rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {assets.map((ast) => (
              <div key={ast.id} className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3.5 hover:border-primary/40 transition-all">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                      <Laptop className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="font-black text-xs text-foreground">{ast.nameAr}</h3>
                      <span className="text-[10px] font-mono text-muted-foreground block">
                        {ast.assetTag}
                      </span>
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[10px] rounded-full px-2.5 font-bold ${
                      ast.status === "assigned"
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-200"
                        : "bg-blue-500/10 text-blue-700 border-blue-200"
                    }`}
                  >
                    {ast.status === "assigned" ? "مسند لموظف" : "متاح في المستودع"}
                  </Badge>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/20 p-3 text-xs space-y-1.5 text-muted-foreground font-mono">
                  <div className="flex justify-between">
                    <span>الرقم التسلسلي:</span>
                    <span className="font-bold text-foreground">{ast.serialNumber}</span>
                  </div>
                  {ast.assignedToEmployeeName && (
                    <div className="flex justify-between font-sans items-center">
                      <span>المستلم:</span>
                      <button
                        type="button"
                        onClick={() => ast.assignedToEmployeeId && openEmployeeProfile(ast.assignedToEmployeeId)}
                        className="font-bold text-foreground hover:text-primary hover:underline cursor-pointer"
                      >
                        {ast.assignedToEmployeeName}
                      </button>
                    </div>
                  )}
                </div>

                {/* Offboarding Clearance Status Indicator */}
                <div
                  data-testid="asset-offboarding-clearance-status"
                  className={`rounded-2xl border px-3 py-2 text-[11px] font-bold flex items-center gap-2 ${
                    ast.status === "assigned"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      : "border-emerald-500/25 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {ast.status === "assigned" ? (
                    <>
                      <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>حالة إخلاء الطرف: مطلوب استرجاع العهدة</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>حالة إخلاء الطرف: مخلاة ومتاحة في المستودع</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Tab 2: Company Documents */}
        <TabsContent value="docs" className="space-y-4 pt-4">
          {canAccessSetup(currentRole) && (
            <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">حوكمة اللوائح الداخلية ومكتبة الوثائق</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  لنشر لائحة جديدة أو ضبط سياسات الإقرار الإلزامي بالاطلاع وتصنيفات العهد، انتقل إلى شاشة التهيئة.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate({ to: "/documents" as any })}
                  className="rounded-full text-xs font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                >
                  <FileText className="h-3.5 w-3.5" />
                  الانتقال إلى خزينة المستندات (/documents)
                </Button>
                <Button
                  size="sm"
                  onClick={() => navigate({ to: "/regulations-setup" as any, search: { screen: "assets_docs_setup" } as any })}
                  className="rounded-full text-xs font-bold gap-1.5 shrink-0"
                >
                  <Settings className="h-3.5 w-3.5" />
                  فتح شاشة تهيئة اللوائح والعهد
                </Button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {companyDocs.map((doc) => (
              <div key={doc.id} className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-3 hover:border-primary/40 transition-all">
                <div className="flex items-start justify-between">
                  <FileText className="h-5 w-5 text-primary" />
                  <Badge variant="outline" className="text-[10px] rounded-full px-2 font-mono">
                    {doc.version}
                  </Badge>
                </div>

                <h3 className="font-black text-xs text-foreground">{doc.titleAr}</h3>
                <p className="text-[11px] text-muted-foreground font-medium">
                  إقرار بالاطلاع: {doc.acknowledgedCount} موظف أكد القراءة
                </p>

                <div className="border-t border-border/60 pt-3 flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toast.info(`جاري تنزيل ملف ${doc.titleAr}`)}
                    className="h-8 text-xs font-bold gap-1 text-primary rounded-full border-border/80 hover:bg-secondary px-3"
                  >
                    <Download className="h-3.5 w-3.5" />
                    تنزيل الملف
                  </Button>
                  <Button
                    size="sm"
                    disabled={acknowledgingDocId === doc.id}
                    onClick={() => handleAcknowledgeDoc(doc.id)}
                    className="h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-full px-3 shadow-xs"
                  >
                    {acknowledgingDocId === doc.id ? "جاري التأكيد..." : "تأكيد القراءة"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Add Asset Modal */}
      <Dialog open={isAddAssetOpen} onOpenChange={setIsAddAssetOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Laptop className="h-5 w-5 text-primary" />
              تسجيل عهدة / جهاز جديد
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              تسجيل بيانات الجهاز والرقم التسلسلي وإسناده لموظف
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold">اسم الجهاز / العهدة *</label>
              <input
                type="text"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="مثال: MacBook Pro 16 M3 Max"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-bold">تصنيف العهدة</label>
              <select
                value={assetCategory}
                onChange={(e) => setAssetCategory(e.target.value as HardwareAsset["category"])}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="laptop">حاسب محمول</option>
                <option value="phone">هاتف</option>
                <option value="vehicle">مركبة</option>
                <option value="security_card">بطاقة أمنية</option>
                <option value="access_key">مفتاح دخول</option>
                <option value="other">أخرى</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block font-bold">رمز الأصل (Asset Tag) * — مثال: TAG-2026-001</label>
              <input
                type="text"
                value={assetTag}
                onChange={(e) => setAssetTag(e.target.value)}
                placeholder="TAG-2026-001"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-bold">الرقم التسلسلي (Serial Number) *</label>
              <input
                type="text"
                value={assetSerial}
                onChange={(e) => setAssetSerial(e.target.value)}
                placeholder="مثال: SN-ABC-123456"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block font-bold">الموظف المستلم (اختياري)</label>
              <select
                value={assignedEmpId}
                onChange={(e) => setAssignedEmpId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">بدون إسناد (متاح في المستودع)</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstNameAr} {emp.lastNameAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {duplicate && <p role="alert" className="text-sm text-destructive">{duplicate}</p>}
          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmittingAsset}
              onClick={() => setIsAddAssetOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingAsset || !assetReady}
              onClick={handleCreateAsset}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 h-9"
            >
              {isSubmittingAsset ? "جاري التسجيل..." : "تأكيد وتسجيل العهدة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Document Modal */}
      <Dialog open={isAddDocOpen} onOpenChange={setIsAddDocOpen}>
        <DialogContent dir="rtl" className="max-w-lg rounded-3xl p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              نشر لائحة / وثيقة تنظيمية جديدة
            </DialogTitle>
            <DialogDescription className="text-xs font-medium">
              إتاحة الوثيقة للموظفين مع تفعيل خاصية الإقرار بالقراءة
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs py-2">
            <div className="space-y-1.5">
              <label className="block font-bold">عنوان الوثيقة أو اللائحة (عربي)</label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="مثال: لائحة تنظيم العمل الداخلية 2026"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <ManagedAttachmentUploader
              bucket="company-documents"
              entityType="company_document"
              companyId={company?.id}
              employeeId={currentUser?.id}
              requestType="company_document"
              attachments={docAttachments}
              onChange={setDocAttachments}
              multiple={false}
              label="ملف الوثيقة أو اللائحة (PDF / Word / Excel)"
              disabled={isSubmittingDoc}
              testId="assets-company-doc-uploader"
            />
            <div className="space-y-1.5">
              <label className="block font-bold">التصنيف</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as CompanyDocument["category"])}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-bold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="policy">لوائح الموارد البشرية والعمل</option>
                <option value="regulation">لوائح تنظيمية</option>
                <option value="handbook">دليل الموظف</option>
                <option value="form">النماذج الرسمية المعتمدة</option>
                <option value="announcement">إعلان</option>
              </select>
            </div>
          </div>

          <DialogFooter className="mt-3 gap-2.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmittingDoc}
              onClick={() => setIsAddDocOpen(false)}
              className="rounded-full text-xs font-bold px-4 h-9"
            >
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingDoc}
              onClick={handleCreateDoc}
              className="rounded-full text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-5 h-9"
            >
              {isSubmittingDoc ? "جاري النشر..." : "نشر الوثيقة للموظفين"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
