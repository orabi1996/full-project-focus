import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  Edit3,
  FileText,
  Landmark,
  Layers,
  Plus,
  Save,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { CompanyProfilePanel } from "../organization/CompanyProfilePanel";
import {
  BASIC_DATA_GROUPS,
  DEFAULT_GL_ACCOUNT_PRESETS,
  DOC_CATEGORY_LABELS_AR,
  evaluateDocumentExpiryStatus,
  getBasicDataScreenMeta,
  GL_COST_CENTER_MODE_LABELS_AR,
  useBasicDataSetup,
  type BasicDataScreenId,
  type CalendarSystemType,
  type CompanyBranchDocCategory,
  type CompanyBranchDocumentRecord,
  type GeneralProgramBasicData,
  type GlAccountMappingRecord,
  type GlCostCenterMode,
  type GlEntrySide,
  type WeekendPatternType,
} from "../../lib/domains/setup/basic-data-setup-store";
import {
  BranchHeadcountLimitsPanel,
  FiscalYearsMonthsPanel,
  SponsorsSetupPanel,
  SuspensionReasonsPanel,
} from "./BasicDataOtherPanels";

const SCREEN_ICONS: Record<BasicDataScreenId, React.ComponentType<{ className?: string }>> = {
  basic_data_general: Settings2,
  account_linking: Landmark,
  company_profile: Building2,
  company_branch_docs: FileText,
  fiscal_years_months: CalendarDays,
  sponsors_setup: UserCheck,
  suspension_reasons: Ban,
  branch_headcount_limits: Users,
};

interface BasicDataSetupCenterProps {
  activeScreen: BasicDataScreenId;
  onSelectScreen: (screen: BasicDataScreenId) => void;
  onBackToOverview?: () => void;
}

const emptyGlForm: Omit<GlAccountMappingRecord, "id"> = {
  componentKey: "",
  componentNameAr: "",
  glAccountCode: "",
  glAccountNameAr: "",
  entrySide: "debit",
  costCenterMode: "by_department",
  isActive: true,
  notes: "",
};

const emptyDocForm: Omit<CompanyBranchDocumentRecord, "id"> = {
  category: "cr",
  titleAr: "",
  documentNumber: "",
  issuerAuthority: "",
  branchId: "company_hq",
  branchNameAr: "المقر الرئيسي للشركة",
  issueDate: "",
  expiryDate: "",
  alertDaysBefore: 30,
  notes: "",
};

export const BasicDataSetupCenter: React.FC<BasicDataSetupCenterProps> = ({
  activeScreen,
  onSelectScreen,
  onBackToOverview,
}) => {
  const { company, workLocations, employees, currentRole } = useApp();
  const canManage = canManageModule(currentRole, "basic_data_setup");
  const [navLayout, setNavLayout] = useState<"sidebar" | "header">("sidebar");

  const { state, updateState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  // Local draft for Screen 1 (General Basic Data)
  const [generalDraft, setGeneralDraft] = useState<GeneralProgramBasicData>(state.general);
  React.useEffect(() => {
    setGeneralDraft(state.general);
  }, [state.general]);

  // Screen 2 (GL Account Linking) modal state
  const [glModalOpen, setGlModalOpen] = useState(false);
  const [editingGlId, setEditingGlId] = useState<string | null>(null);
  const [glForm, setGlForm] = useState<Omit<GlAccountMappingRecord, "id">>({ ...emptyGlForm });

  // Screen 4 (Company & Branch Docs) state
  const [docSearch, setDocSearch] = useState("");
  const [docBranchFilter, setDocBranchFilter] = useState("all");
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docForm, setDocForm] = useState<Omit<CompanyBranchDocumentRecord, "id">>({
    ...emptyDocForm,
  });

  const activeMeta = getBasicDataScreenMeta(activeScreen);

  const screenBadges: Record<BasicDataScreenId, string> = useMemo(
    () => ({
      basic_data_general: generalDraft.defaultCurrency,
      account_linking: `${state.glMappings.length}`,
      company_profile: company?.crNumber ? "مكتمل" : "تجهيز",
      company_branch_docs: `${state.branchDocuments.length}`,
      fiscal_years_months: `${state.fiscalYears.length} سنة`,
      sponsors_setup: `${state.sponsors.length}`,
      suspension_reasons: `${state.suspensionReasons.length}`,
      branch_headcount_limits: `${Math.max(workLocations.length, state.branchLimits.length)} فرع`,
    }),
    [
      generalDraft.defaultCurrency,
      state.glMappings.length,
      company?.crNumber,
      state.branchDocuments.length,
      state.fiscalYears.length,
      state.sponsors.length,
      state.suspensionReasons.length,
      workLocations.length,
      state.branchLimits.length,
    ],
  );

  // Handlers — Screen 1: General Program Basic Data
  const handleSaveGeneralBasicData = () => {
    if (!canManage) {
      toast.error("ليس لديك صلاحية تعديل تهيئة البيانات الأساسية");
      return;
    }
    updateState((prev) => ({
      ...prev,
      general: { ...generalDraft, updatedAt: new Date().toISOString() },
    }));
    toast.success("تم حفظ تهيئة البيانات الأساسية للبرنامج بنجاح");
  };

  // Handlers — Screen 2: Account Linking (GL Mapping)
  const openAddGl = () => {
    setEditingGlId(null);
    setGlForm({ ...emptyGlForm });
    setGlModalOpen(true);
  };

  const openEditGl = (row: GlAccountMappingRecord) => {
    setEditingGlId(row.id);
    setGlForm({
      componentKey: row.componentKey,
      componentNameAr: row.componentNameAr,
      glAccountCode: row.glAccountCode,
      glAccountNameAr: row.glAccountNameAr,
      entrySide: row.entrySide,
      costCenterMode: row.costCenterMode,
      isActive: row.isActive,
      notes: row.notes ?? "",
    });
    setGlModalOpen(true);
  };

  const handleSaveGl = () => {
    if (!canManage) return;
    if (!glForm.componentNameAr.trim() || !glForm.glAccountCode.trim()) {
      toast.error("يرجى إدخال اسم البند ورقم الحساب المحاسبي (GL)");
      return;
    }
    if (editingGlId) {
      updateState((prev) => ({
        ...prev,
        glMappings: prev.glMappings.map((g) =>
          g.id === editingGlId ? { ...glForm, id: editingGlId } : g,
        ),
      }));
      toast.success("تم تحديث ربط الحساب المحاسبي بنجاح");
    } else {
      const created: GlAccountMappingRecord = {
        ...glForm,
        id: `gl_${Date.now()}`,
        componentKey: glForm.componentKey.trim() || `custom_${Date.now()}`,
      };
      updateState((prev) => ({ ...prev, glMappings: [...prev.glMappings, created] }));
      toast.success("تم إضافة ربط الحساب المحاسبي بنجاح");
    }
    setGlModalOpen(false);
  };

  const handleApplyDefaultCoa = () => {
    if (!canManage) return;
    updateState((prev) => {
      const existing = new Set(prev.glMappings.map((g) => g.componentKey));
      const missing = DEFAULT_GL_ACCOUNT_PRESETS.filter((p) => !existing.has(p.componentKey));
      if (missing.length === 0) {
        toast.info("جميع بنود دليل الحسابات الافتراضية مربوطة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} حسابات قياسية من دليل الحسابات السعودي`);
      return {
        ...prev,
        glMappings: [...prev.glMappings, ...missing.map((m) => ({ ...m }))],
      };
    });
  };

  // Handlers — Screen 4: Company & Branch Official Documents
  const branchOptions = useMemo(() => {
    const base = [{ id: "company_hq", nameAr: "المقر الرئيسي للشركة" }];
    for (const loc of workLocations) {
      base.push({
        id: loc.id,
        nameAr: loc.nameAr || loc.nameEn || loc.code || "فرع",
      });
    }
    return base;
  }, [workLocations]);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return state.branchDocuments.filter((doc) => {
      if (docBranchFilter !== "all" && doc.branchId !== docBranchFilter) return false;
      if (!q) return true;
      return [doc.titleAr, doc.documentNumber, doc.issuerAuthority, doc.branchNameAr]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [state.branchDocuments, docSearch, docBranchFilter]);

  const openAddDoc = () => {
    setEditingDocId(null);
    setDocForm({ ...emptyDocForm });
    setDocModalOpen(true);
  };

  const openEditDoc = (doc: CompanyBranchDocumentRecord) => {
    setEditingDocId(doc.id);
    setDocForm({
      category: doc.category,
      titleAr: doc.titleAr,
      documentNumber: doc.documentNumber,
      issuerAuthority: doc.issuerAuthority,
      branchId: doc.branchId,
      branchNameAr: doc.branchNameAr,
      issueDate: doc.issueDate,
      expiryDate: doc.expiryDate,
      alertDaysBefore: doc.alertDaysBefore,
      notes: doc.notes ?? "",
    });
    setDocModalOpen(true);
  };

  const handleSaveDoc = () => {
    if (!canManage) return;
    if (!docForm.documentNumber.trim()) {
      toast.error("يرجى إدخال رقم المستند أو السجل");
      return;
    }
    const resolvedTitle = docForm.titleAr.trim() || DOC_CATEGORY_LABELS_AR[docForm.category];
    const resolvedBranch =
      branchOptions.find((b) => b.id === docForm.branchId)?.nameAr || "المقر الرئيسي للشركة";

    const payload = {
      ...docForm,
      titleAr: resolvedTitle,
      branchNameAr: resolvedBranch,
    };

    if (editingDocId) {
      updateState((prev) => ({
        ...prev,
        branchDocuments: prev.branchDocuments.map((d) =>
          d.id === editingDocId ? { ...payload, id: editingDocId } : d,
        ),
      }));
      toast.success("تم تحديث مستند الشركة / الفرع بنجاح");
    } else {
      updateState((prev) => ({
        ...prev,
        branchDocuments: [...prev.branchDocuments, { ...payload, id: `cbdoc_${Date.now()}` }],
      }));
      toast.success("تم حفظ المستند الرسمي بنجاح");
    }
    setDocModalOpen(false);
  };

  const handleSeedCoreLegalDocs = () => {
    if (!canManage) return;
    const today = new Date();
    const nextYear = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate())
      .toISOString()
      .slice(0, 10);
    const todayIso = today.toISOString().slice(0, 10);

    const templates: Array<Omit<CompanyBranchDocumentRecord, "id">> = [
      {
        category: "cr",
        titleAr: "السجل التجاري الرئيسي",
        documentNumber: company?.crNumber || "1010000000",
        issuerAuthority: "وزارة التجارة",
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي للشركة",
        issueDate: todayIso,
        expiryDate: nextYear,
        alertDaysBefore: 60,
      },
      {
        category: "zatca_vat",
        titleAr: "شهادة التسجيل في ضريبة القيمة المضافة",
        documentNumber: company?.taxNumber || "300000000000003",
        issuerAuthority: "هيئة الزكاة والضريبة والجمارك (ZATCA)",
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي للشركة",
        issueDate: todayIso,
        expiryDate: nextYear,
        alertDaysBefore: 30,
      },
      {
        category: "gosi",
        titleAr: "شهادة التأمينات الاجتماعية للمنشأة",
        documentNumber: company?.gosiNumber || "500000000",
        issuerAuthority: "المؤسسة العامة للتأمينات الاجتماعية (GOSI)",
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي للشركة",
        issueDate: todayIso,
        expiryDate: nextYear,
        alertDaysBefore: 30,
      },
      {
        category: "baladiya",
        titleAr: "رخصة الأنشطة التجارية (بلدي)",
        documentNumber: "BLD-2026-001",
        issuerAuthority: "أمانة المنطقة / منصة بلدي",
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي للشركة",
        issueDate: todayIso,
        expiryDate: nextYear,
        alertDaysBefore: 45,
      },
    ];

    updateState((prev) => {
      const existingCats = new Set(
        prev.branchDocuments
          .filter((d) => d.branchId === "company_hq")
          .map((d) => d.category),
      );
      const missing = templates.filter((t) => !existingCats.has(t.category));
      if (missing.length === 0) {
        toast.info("المستندات الرسمية الأساسية للمقر الرئيسي مضافة بالفعل");
        return prev;
      }
      toast.success(`تمت إضافة ${missing.length} مستندات رسمية أساسية للمنشأة`);
      return {
        ...prev,
        branchDocuments: [
          ...prev.branchDocuments,
          ...missing.map((m, idx) => ({ ...m, id: `cbdoc_seed_${Date.now()}_${idx}` })),
        ],
      };
    });
  };

  return (
    <div
      data-testid="basic-data-setup-center"
      className="max-w-7xl mx-auto space-y-5 pb-12"
      dir="rtl"
    >
      {/* Clean Dedicated Page Header — إعدادات النظام */}
      <header className="rounded-3xl border border-border/80 bg-card px-6 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <Settings2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
                إعدادات النظام
              </h1>
              <Badge
                variant="outline"
                className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/20"
              >
                تهيئة البيانات الأساسية
              </Badge>
              {company?.legalNameAr && (
                <Badge
                  variant="outline"
                  className="rounded-full text-[11px] font-bold bg-muted/40 text-muted-foreground"
                >
                  {company.legalNameAr}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {activeMeta.titleAr} — {activeMeta.subtitleAr}
            </p>
          </div>
        </div>

        {/* Layout Mode Switcher (Side Menu default vs Top Header) */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
          <div
            data-testid="basic-data-layout-toggle"
            className="inline-flex items-center rounded-full border border-border/80 bg-muted/40 p-1 gap-1"
          >
            <button
              type="button"
              onClick={() => setNavLayout("sidebar")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                navLayout === "sidebar"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              قائمة جانبية
            </button>
            <button
              type="button"
              onClick={() => setNavLayout("header")}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                navLayout === "header"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              شريط علوي
            </button>
          </div>
          {onBackToOverview && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onBackToOverview}
              className="rounded-full text-xs font-bold h-8 px-3.5 cursor-pointer"
            >
              رجوع
            </Button>
          )}
        </div>
      </header>

      {/* Master-Detail Shell: Dedicated Side Menu OR Top Header + Clean Isolated Active Screen */}
      <div
        className={
          navLayout === "sidebar"
            ? "grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-5 items-start"
            : "space-y-5"
        }
      >
        <aside
          data-testid="basic-data-side-menu"
          aria-label="قائمة تهيئة البيانات الأساسية"
          className={
            navLayout === "sidebar"
              ? "rounded-3xl border border-border/80 bg-card p-4 shadow-2xs lg:sticky lg:top-4 space-y-4"
              : "rounded-3xl border border-border/80 bg-card p-4 shadow-2xs grid grid-cols-1 lg:grid-cols-3 gap-4"
          }
        >
          {BASIC_DATA_GROUPS.map((group, groupIndex) => (
            <div
              key={group.id}
              data-testid={`basic-data-group-${group.id}`}
              className={
                navLayout === "sidebar"
                  ? `${groupIndex > 0 ? "pt-3.5 border-t border-border/60" : ""} space-y-1.5`
                  : "rounded-2xl border border-border/60 bg-muted/15 p-3 space-y-1.5"
              }
            >
              <div className="flex items-center justify-between px-2 pb-1">
                <div className="flex items-center gap-2">
                  <span className="h-5 w-5 rounded-lg bg-primary/10 text-primary text-[11px] font-black flex items-center justify-center shrink-0">
                    {groupIndex + 1}
                  </span>
                  <h2 className="text-xs font-black text-foreground">{group.titleAr}</h2>
                </div>
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {group.screens.length}
                </span>
              </div>

              <div className="space-y-1">
                {group.screens.map((screenId) => {
                  const meta = getBasicDataScreenMeta(screenId);
                  const Icon = SCREEN_ICONS[screenId];
                  const isActive = activeScreen === screenId;
                  return (
                    <button
                      key={screenId}
                      type="button"
                      data-testid={`basic-data-nav-${screenId}`}
                      onClick={() => onSelectScreen(screenId)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all cursor-pointer text-start ${
                        isActive
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{meta.titleAr}</span>
                      </span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0 ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {screenBadges[screenId]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Active Screen Canvas — Completely Isolated & Spacious */}
        <main className="rounded-3xl border border-border/80 bg-card p-5 sm:p-6 shadow-2xs min-w-0">
        {/* ================= 1. تهيئة البيانات الأساسية ================= */}
        {activeScreen === "basic_data_general" && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <Settings2 className="h-5 w-5 text-primary" />
                  تهيئة البيانات الأساسية للبرنامج
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ضبط القواعد العامة للنظام: الدولة والعملة الافتراضية، التقويم، ترقيم الموظفين، فترة التجربة، ويوم إقفال الرواتب.
                </p>
              </div>
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveGeneralBasicData}
                  className="rounded-full text-xs font-bold gap-1.5 h-9 px-5 cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  حفظ التهيئة العامة
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              <div className="rounded-2xl border border-border/70 bg-muted/15 p-4 space-y-3">
                <div className="font-black text-foreground">الهوية الإقليمية والتقويم</div>
                <div className="space-y-1">
                  <label className="font-bold text-muted-foreground">الدولة الافتراضية</label>
                  <select
                    disabled={!canManage}
                    value={generalDraft.defaultCountryCode}
                    onChange={(e) =>
                      setGeneralDraft({ ...generalDraft, defaultCountryCode: e.target.value })
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-semibold"
                  >
                    <option value="SA">المملكة العربية السعودية (SA)</option>
                    <option value="EG">جمهورية مصر العربية (EG)</option>
                    <option value="AE">الإمارات العربية المتحدة (AE)</option>
                    <option value="KW">الكويت (KW)</option>
                    <option value="QA">قطر (QA)</option>
                    <option value="BH">البحرين (BH)</option>
                    <option value="OM">عُمان (OM)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-muted-foreground">العملة الافتراضية</label>
                  <select
                    disabled={!canManage}
                    value={generalDraft.defaultCurrency}
                    onChange={(e) =>
                      setGeneralDraft({ ...generalDraft, defaultCurrency: e.target.value })
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                  >
                    <option value="SAR">SAR — ريال سعودي</option>
                    <option value="EGP">EGP — جنيه مصري</option>
                    <option value="AED">AED — درهم إماراتي</option>
                    <option value="KWD">KWD — دينار كويتي</option>
                    <option value="QAR">QAR — ريال قطري</option>
                    <option value="USD">USD — دولار أمريكي</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-muted-foreground">نظام التقويم المعتمد</label>
                  <select
                    disabled={!canManage}
                    value={generalDraft.calendarSystem}
                    onChange={(e) =>
                      setGeneralDraft({
                        ...generalDraft,
                        calendarSystem: e.target.value as CalendarSystemType,
                      })
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-semibold"
                  >
                    <option value="both">مزدوج (ميلادي + هجري أم القرى)</option>
                    <option value="gregorian">ميلادي فقط</option>
                    <option value="hijri">هجري (أم القرى)</option>
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-muted/15 p-4 space-y-3">
                <div className="font-black text-foreground">ترقيم الموظفين والعقود</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">بادئة الرقم الوظيفي</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={generalDraft.employeeCodePrefix}
                      onChange={(e) =>
                        setGeneralDraft({ ...generalDraft, employeeCodePrefix: e.target.value })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">بداية التسلسل</label>
                    <input
                      type="number"
                      min={1}
                      disabled={!canManage}
                      value={generalDraft.employeeCodeStartNumber}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          employeeCodeStartNumber: Number(e.target.value) || 1001,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">فترة التجربة (أيام)</label>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      disabled={!canManage}
                      value={generalDraft.defaultProbationDays}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          defaultProbationDays: Number(e.target.value) || 90,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">مدة العقد (أشهر)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      disabled={!canManage}
                      value={generalDraft.defaultContractMonths}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          defaultContractMonths: Number(e.target.value) || 12,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-muted-foreground">عطلة نهاية الأسبوع</label>
                  <select
                    disabled={!canManage}
                    value={generalDraft.weekendPattern}
                    onChange={(e) =>
                      setGeneralDraft({
                        ...generalDraft,
                        weekendPattern: e.target.value as WeekendPatternType,
                      })
                    }
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 font-semibold"
                  >
                    <option value="fri_sat">الجمعة والسبت</option>
                    <option value="sat_sun">السبت والأحد</option>
                    <option value="fri_only">الجمعة فقط</option>
                  </select>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-muted/15 p-4 space-y-3">
                <div className="font-black text-foreground">ضوابط الرواتب والتنبيهات</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">يوم إقفال الرواتب</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      disabled={!canManage}
                      value={generalDraft.payrollCutoffDay}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          payrollCutoffDay: Math.max(1, Math.min(31, Number(e.target.value) || 25)),
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">أيام احتساب الشهر</label>
                    <input
                      type="number"
                      min={22}
                      max={31}
                      disabled={!canManage}
                      value={generalDraft.standardMonthlyWorkDays}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          standardMonthlyWorkDays: Number(e.target.value) || 30,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">تنبيه انتهاء الوثائق (يوم)</label>
                    <input
                      type="number"
                      min={7}
                      max={180}
                      disabled={!canManage}
                      value={generalDraft.docExpiryAlertDays}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          docExpiryAlertDays: Number(e.target.value) || 30,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-muted-foreground">تنبيه انتهاء الإقامة (يوم)</label>
                    <input
                      type="number"
                      min={7}
                      max={180}
                      disabled={!canManage}
                      value={generalDraft.iqamaExpiryAlertDays}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          iqamaExpiryAlertDays: Number(e.target.value) || 60,
                        })
                      }
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="space-y-2 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={generalDraft.enforceBranchHeadcountCap}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          enforceBranchHeadcountCap: e.target.checked,
                        })
                      }
                    />
                    <span className="font-semibold">تفعيل التحقق من سقف أعداد الفروع عند التعيين</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={generalDraft.requireReasonOnPayrollHold}
                      onChange={(e) =>
                        setGeneralDraft({
                          ...generalDraft,
                          requireReasonOnPayrollHold: e.target.checked,
                        })
                      }
                    />
                    <span className="font-semibold">إلزام اختيار سبب إيقاف عند إيقاف المسير</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= 2. تهيئة ربط الحسابات ================= */}
        {activeScreen === "account_linking" && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <Landmark className="h-5 w-5 text-primary" />
                  تهيئة ربط الحسابات المحاسبية (GL Mapping)
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  ربط بنود مسيرات الرواتب والبدلات والتأمينات والسلف ونهاية الخدمة بأرقام شجرة الحسابات لتوليد القيود المحاسبية آلياً.
                </p>
              </div>
              {canManage && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleApplyDefaultCoa}
                    className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    تعبئة دليل الحسابات القياسي
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={openAddGl}
                    className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    إضافة ربط حساب
                  </Button>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      <th className="py-3 px-4 text-start">بند الموارد البشرية / الرواتب</th>
                      <th className="py-3 px-4 text-start">رقم الحساب (GL)</th>
                      <th className="py-3 px-4 text-start">اسم الحساب المحاسبي</th>
                      <th className="py-3 px-4 text-start">الطبيعة</th>
                      <th className="py-3 px-4 text-start">توجيه مركز التكلفة</th>
                      <th className="py-3 px-4 text-start">الحالة</th>
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {state.glMappings.map((row) => (
                      <tr key={row.id} className="classera-table-row">
                        <td className="py-3 px-4 font-bold text-foreground">
                          {row.componentNameAr}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-primary">
                          {row.glAccountCode}
                        </td>
                        <td className="py-3 px-4 text-foreground/90">{row.glAccountNameAr}</td>
                        <td className="py-3 px-4">
                          <Badge
                            variant="outline"
                            className={`rounded-full text-[10px] font-bold ${
                              row.entrySide === "debit"
                                ? "bg-blue-500/10 text-blue-700 border-blue-300"
                                : "bg-amber-500/10 text-amber-800 border-amber-300"
                            }`}
                          >
                            {row.entrySide === "debit" ? "مدين (Debit)" : "دائن (Credit)"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-muted-foreground">
                          {GL_COST_CENTER_MODE_LABELS_AR[row.costCenterMode]}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant="outline"
                            className={`rounded-full text-[10px] font-bold ${
                              row.isActive
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                                : "bg-slate-500/10 text-slate-600 border-slate-300"
                            }`}
                          >
                            {row.isActive ? "مفعّل" : "معطّل"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            {canManage && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEditGl(row)}
                                  className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    updateState((prev) => ({
                                      ...prev,
                                      glMappings: prev.glMappings.filter((g) => g.id !== row.id),
                                    }));
                                    toast.success("تم حذف ربط الحساب");
                                  }}
                                  className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= 3. تهيئة بيانات الشركة ================= */}
        {activeScreen === "company_profile" && <CompanyProfilePanel />}

        {/* ================= 4. مستندات الشركة والأفرع ================= */}
        {activeScreen === "company_branch_docs" && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" />
                  مستندات الشركة والأفرع الرسمية
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  متابعة السجلات التجارية، شهادة ZATCA، التأمينات GOSI، رخص البلدية، الدفاع المدني، وعقود إيجار الفروع مع تنبيهات الانتهاء.
                </p>
              </div>
              {canManage && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleSeedCoreLegalDocs}
                    className="rounded-full text-xs font-bold gap-1.5 h-9 px-3.5 cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-primary" />
                    تعبئة المستندات النظامية الأساسية
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={openAddDoc}
                    className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    إضافة مستند رسمي
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="بحث باسم المستند أو رقمه..."
                  className="rounded-full border border-border bg-background ps-8 pe-3 py-1.5 text-xs w-60"
                />
              </div>
              <select
                value={docBranchFilter}
                onChange={(e) => setDocBranchFilter(e.target.value)}
                className="rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-bold"
              >
                <option value="all">جميع الأفرع والمقر الرئيسي</option>
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="classera-table-head">
                      <th className="py-3 px-4 text-start">المستند</th>
                      <th className="py-3 px-4 text-start">الفرع / الكيان</th>
                      <th className="py-3 px-4 text-start">رقم المستند</th>
                      <th className="py-3 px-4 text-start">جهة الإصدار</th>
                      <th className="py-3 px-4 text-start">تاريخ الانتهاء</th>
                      <th className="py-3 px-4 text-start">الحالة</th>
                      <th className="py-3 px-4 text-end">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredDocs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-muted-foreground">
                          لا توجد مستندات مسجلة بعد. اضغط «تعبئة المستندات النظامية الأساسية» أو «إضافة مستند رسمي».
                        </td>
                      </tr>
                    ) : (
                      filteredDocs.map((doc) => {
                        const expiry = evaluateDocumentExpiryStatus(
                          doc.expiryDate,
                          doc.alertDaysBefore,
                        );
                        return (
                          <tr key={doc.id} className="classera-table-row">
                            <td className="py-3 px-4">
                              <div className="font-bold text-foreground">{doc.titleAr}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {DOC_CATEGORY_LABELS_AR[doc.category]}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-semibold">{doc.branchNameAr}</td>
                            <td className="py-3 px-4 font-mono font-bold text-primary">
                              {doc.documentNumber}
                            </td>
                            <td className="py-3 px-4 text-muted-foreground">
                              {doc.issuerAuthority || "—"}
                            </td>
                            <td className="py-3 px-4 font-mono">
                              {doc.expiryDate || "غير محدد"}
                            </td>
                            <td className="py-3 px-4">
                              {expiry.status === "expired" ? (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-700 border-rose-300 gap-1"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  منتهي
                                </Badge>
                              ) : expiry.status === "expiring_soon" ? (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-800 border-amber-300 gap-1"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  متبقي {expiry.daysRemaining} يوم
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300 gap-1"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  ساري
                                </Badge>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1">
                                {canManage && (
                                  <>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => openEditDoc(doc)}
                                      className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        updateState((prev) => ({
                                          ...prev,
                                          branchDocuments: prev.branchDocuments.filter(
                                            (d) => d.id !== doc.id,
                                          ),
                                        }));
                                        toast.success("تم حذف المستند");
                                      }}
                                      className="h-7 w-7 p-0 rounded-lg text-destructive hover:text-destructive cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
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
          </div>
        )}

        {/* ================= 5..8. إعدادات أخرى ================= */}
        {activeScreen === "fiscal_years_months" && (
          <FiscalYearsMonthsPanel
            state={state}
            updateState={updateState}
            canManage={canManage}
          />
        )}

        {activeScreen === "sponsors_setup" && (
          <SponsorsSetupPanel
            state={state}
            updateState={updateState}
            employees={employees}
            canManage={canManage}
          />
        )}

        {activeScreen === "suspension_reasons" && (
          <SuspensionReasonsPanel
            state={state}
            updateState={updateState}
            canManage={canManage}
          />
        )}

        {activeScreen === "branch_headcount_limits" && (
          <BranchHeadcountLimitsPanel
            state={state}
            updateState={updateState}
            workLocations={workLocations}
            employees={employees}
            canManage={canManage}
          />
        )}
        </main>
      </div>

      {/* Modal — GL Account Mapping */}
      <Dialog open={glModalOpen} onOpenChange={setGlModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingGlId ? "تعديل ربط الحساب المحاسبي" : "إضافة ربط حساب محاسبي جديد"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              حدد بند الرواتب أو الموارد البشرية ورقم الحساب المقابل في شجرة الحسابات.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">بند الرواتب / الموارد البشرية *</label>
              <input
                type="text"
                value={glForm.componentNameAr}
                onChange={(e) => setGlForm({ ...glForm, componentNameAr: e.target.value })}
                placeholder="مثال: مصروف بدل السكن"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">رقم الحساب المحاسبي (GL Code) *</label>
              <input
                type="text"
                value={glForm.glAccountCode}
                onChange={(e) => setGlForm({ ...glForm, glAccountCode: e.target.value })}
                placeholder="510101"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">اسم الحساب في الشجرة</label>
              <input
                type="text"
                value={glForm.glAccountNameAr}
                onChange={(e) => setGlForm({ ...glForm, glAccountNameAr: e.target.value })}
                placeholder="رواتب وأجور الموظفين"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">طبيعة القيد</label>
              <select
                value={glForm.entrySide}
                onChange={(e) => setGlForm({ ...glForm, entrySide: e.target.value as GlEntrySide })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                <option value="debit">مدين (Debit)</option>
                <option value="credit">دائن (Credit)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">توجيه مركز التكلفة</label>
              <select
                value={glForm.costCenterMode}
                onChange={(e) =>
                  setGlForm({ ...glForm, costCenterMode: e.target.value as GlCostCenterMode })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(GL_COST_CENTER_MODE_LABELS_AR) as GlCostCenterMode[]).map((k) => (
                  <option key={k} value={k}>
                    {GL_COST_CENTER_MODE_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setGlModalOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleSaveGl}
              className="rounded-full text-xs font-bold px-5"
            >
              حفظ الربط
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal — Company & Branch Document */}
      <Dialog open={docModalOpen} onOpenChange={setDocModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-6" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingDocId ? "تعديل مستند رسمي" : "إضافة مستند للشركة أو فرع"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              وثّق السجلات والتراخيص الرسمية مع تفعيل التنبيه المبكر قبل تاريخ الانتهاء.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-bold">نوع المستند</label>
              <select
                value={docForm.category}
                onChange={(e) =>
                  setDocForm({ ...docForm, category: e.target.value as CompanyBranchDocCategory })
                }
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {(Object.keys(DOC_CATEGORY_LABELS_AR) as CompanyBranchDocCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {DOC_CATEGORY_LABELS_AR[k]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold">الكيان / الفرع المرتبط</label>
              <select
                value={docForm.branchId}
                onChange={(e) => setDocForm({ ...docForm, branchId: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              >
                {branchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-bold">مسمى المستند</label>
              <input
                type="text"
                value={docForm.titleAr}
                onChange={(e) => setDocForm({ ...docForm, titleAr: e.target.value })}
                placeholder={DOC_CATEGORY_LABELS_AR[docForm.category]}
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">رقم المستند / السجل *</label>
              <input
                type="text"
                value={docForm.documentNumber}
                onChange={(e) => setDocForm({ ...docForm, documentNumber: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">جهة الإصدار</label>
              <input
                type="text"
                value={docForm.issuerAuthority}
                onChange={(e) => setDocForm({ ...docForm, issuerAuthority: e.target.value })}
                placeholder="مثال: وزارة التجارة / بلدي"
                className="w-full rounded-xl border border-border bg-background px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">تاريخ الإصدار</label>
              <input
                type="date"
                value={docForm.issueDate}
                onChange={(e) => setDocForm({ ...docForm, issueDate: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold">تاريخ الانتهاء</label>
              <input
                type="date"
                value={docForm.expiryDate}
                onChange={(e) => setDocForm({ ...docForm, expiryDate: e.target.value })}
                className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDocModalOpen(false)}
              className="rounded-full text-xs font-bold px-4"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              onClick={handleSaveDoc}
              className="rounded-full text-xs font-bold px-5"
            >
              حفظ المستند
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
