import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Globe2,
  Loader2,
  MapPin,
  Network,
  Rocket,
  Save,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { useShiftMutations } from "../../lib/domains/shifts";
import { useLeaveMutations } from "../../lib/domains/leaves";
import { normalizeLeaveTypeName } from "../../lib/data/operational-repository";
import { calculateSetupProgress } from "../../lib/domains/setup/setup-progress";
import type { SetupTabId } from "../../lib/domains/setup/settings-catalog";
import {
  COUNTRY_SETUP_PRESETS,
  QUICK_LEAVE_PRESETS,
  QUICK_SHIFT_PRESETS,
  buildLeaveTypeInputFromPreset,
  buildShiftPayloadFromPreset,
  filterMissingLeavePresets,
  filterMissingShiftPresets,
  resolveWizardInitialStep,
  type CountrySetupPreset,
  type QuickLeavePreset,
  type QuickShiftPreset,
  type WizardStepNumber,
} from "../../lib/domains/setup/quick-setup-presets";
import type { CompanyProfile } from "../../types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

export interface GuidedSystemSetupWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJumpToTab: (tab: SetupTabId) => void;
  onGoToDashboard: () => void;
}

interface CompanyQuickFormState {
  legalNameAr: string;
  legalNameEn: string;
  crNumber: string;
  taxNumber: string;
  country: string;
  currency: string;
  timezone: string;
  fiscalYearStartMonth: number;
}

const WIZARD_STEPS: ReadonlyArray<{
  step: WizardStepNumber;
  labelAr: string;
  shortAr: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { step: 1, labelAr: "بيانات المنشأة", shortAr: "المنشأة", icon: Building2 },
  { step: 2, labelAr: "الهيكل والمقار", shortAr: "الهيكل", icon: Network },
  { step: 3, labelAr: "الورديات الرسمية", shortAr: "الورديات", icon: Clock },
  { step: 4, labelAr: "لائحة الإجازات", shortAr: "الإجازات", icon: CalendarCheck },
  { step: 5, labelAr: "المراجعة والانطلاق", shortAr: "الانطلاق", icon: Rocket },
];

export const GuidedSystemSetupWizard: React.FC<GuidedSystemSetupWizardProps> = ({
  open,
  onOpenChange,
  onJumpToTab,
  onGoToDashboard,
}) => {
  const {
    company,
    orgUnits,
    workLocations,
    costCenters,
    jobPositions,
    shifts,
    leaveTypes,
    currentRole,
    updateCompany,
    refreshCoreData,
  } = useApp();

  const canManage = canManageModule(currentRole, "setup");
  const { addShift: createShift } = useShiftMutations(company?.id);
  const { addLeaveType } = useLeaveMutations();

  const progress = useMemo(
    () =>
      calculateSetupProgress({
        company,
        orgUnits,
        workLocations,
        costCenters,
        jobPositions,
        shifts,
        leaveTypes,
      }),
    [company, orgUnits, workLocations, costCenters, jobPositions, shifts, leaveTypes],
  );

  const hasCompany = Boolean(company?.legalNameAr?.trim() && company?.crNumber?.trim());
  const hasOrg = orgUnits.length > 0 && workLocations.length > 0;
  const hasShifts = shifts.length > 0;
  const hasLeaves = leaveTypes.length > 0;

  const [activeStep, setActiveStep] = useState<WizardStepNumber>(() =>
    resolveWizardInitialStep({ hasCompany, hasOrg, hasShifts, hasLeaves }),
  );

  const [companyForm, setCompanyForm] = useState<CompanyQuickFormState>({
    legalNameAr: company?.legalNameAr ?? "",
    legalNameEn: company?.legalNameEn ?? "",
    crNumber: company?.crNumber ?? "",
    taxNumber: company?.taxNumber ?? "",
    country: company?.country || "SA",
    currency: company?.currency || "SAR",
    timezone: company?.timezone || "Asia/Riyadh",
    fiscalYearStartMonth: company?.fiscalYearStartMonth || 1,
  });

  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [activatingShiftId, setActivatingShiftId] = useState<string | null>(null);
  const [activatingLeaveId, setActivatingLeaveId] = useState<string | null>(null);
  const [isActivatingAllLeaves, setIsActivatingAllLeaves] = useState(false);
  const [activatedLeaveNames, setActivatedLeaveNames] = useState<Set<string>>(() => new Set());
  const leaveActionLockRef = useRef(false);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setActiveStep(
        resolveWizardInitialStep({
          hasCompany,
          hasOrg,
          hasShifts,
          hasLeaves,
        }),
      );
      setCompanyForm({
        legalNameAr: company?.legalNameAr ?? "",
        legalNameEn: company?.legalNameEn ?? "",
        crNumber: company?.crNumber ?? "",
        taxNumber: company?.taxNumber ?? "",
        country: company?.country || "SA",
        currency: company?.currency || "SAR",
        timezone: company?.timezone || "Asia/Riyadh",
        fiscalYearStartMonth: company?.fiscalYearStartMonth || 1,
      });
    }
    prevOpenRef.current = open;
  }, [open, hasCompany, hasOrg, hasShifts, hasLeaves, company]);

  const missingShiftPresets = useMemo(
    () => filterMissingShiftPresets(shifts, QUICK_SHIFT_PRESETS),
    [shifts],
  );
  const missingShiftIds = useMemo(
    () => new Set(missingShiftPresets.map((p) => p.id)),
    [missingShiftPresets],
  );

  const normalizedExistingLeaveNames = useMemo(() => {
    const set = new Set<string>(activatedLeaveNames);
    for (const lt of leaveTypes) {
      const norm = normalizeLeaveTypeName(lt.nameAr || "");
      if (norm) set.add(norm);
    }
    return set;
  }, [leaveTypes, activatedLeaveNames]);

  const missingLeavePresets = useMemo(
    () =>
      filterMissingLeavePresets(leaveTypes, QUICK_LEAVE_PRESETS).filter(
        (preset) => !normalizedExistingLeaveNames.has(normalizeLeaveTypeName(preset.nameAr)),
      ),
    [leaveTypes, normalizedExistingLeaveNames],
  );
  const missingLeaveIds = useMemo(
    () => new Set(missingLeavePresets.map((p) => p.id)),
    [missingLeavePresets],
  );

  const handleApplyCountryPreset = (preset: CountrySetupPreset) => {
    if (!canManage) return;
    setCompanyForm((prev) => ({
      ...prev,
      country: preset.code,
      currency: preset.currency,
      timezone: preset.timezone,
      fiscalYearStartMonth: preset.fiscalYearStartMonth,
    }));
  };

  const handleSaveCompanyQuick = async (advanceAfterSave = false) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية تعديل بيانات المنشأة");
      return;
    }
    if (!companyForm.legalNameAr.trim()) {
      toast.error("يرجى إدخال الاسم القانوني للمنشأة بالعربية");
      return;
    }
    if (!companyForm.crNumber.trim()) {
      toast.error("يرجى إدخال رقم السجل التجاري الرسمي");
      return;
    }

    setIsSavingCompany(true);
    try {
      const updatedProfile: CompanyProfile = {
        ...company,
        id: company?.id ?? "",
        legalNameAr: companyForm.legalNameAr.trim(),
        legalNameEn: companyForm.legalNameEn.trim() || companyForm.legalNameAr.trim(),
        crNumber: companyForm.crNumber.trim(),
        taxNumber: companyForm.taxNumber.trim(),
        country: companyForm.country.trim() || "SA",
        currency: companyForm.currency.trim().toUpperCase() || "SAR",
        timezone: companyForm.timezone.trim() || "Asia/Riyadh",
        headquartersAddress: company?.headquartersAddress ?? "",
        fiscalYearStartMonth: companyForm.fiscalYearStartMonth || 1,
      };

      const ok = await updateCompany(updatedProfile);
      if (ok) {
        await refreshCoreData();
        toast.success("تم حفظ بيانات المنشأة واعتماد الإعدادات الإقليمية بنجاح");
        if (advanceAfterSave) {
          setActiveStep(2);
        }
      }
    } catch {
      toast.error("تعذر حفظ بيانات المنشأة حالياً");
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handleActivateShiftPreset = async (preset: QuickShiftPreset) => {
    if (!canManage) {
      toast.error("لا تملك صلاحية إضافة الورديات");
      return;
    }
    const stillMissing = filterMissingShiftPresets(shifts, [preset]).length > 0;
    if (!stillMissing) {
      toast.info(`الوردية «${preset.nameAr}» مفعّلة مسبقاً`);
      return;
    }

    setActivatingShiftId(preset.id);
    try {
      const payload = buildShiftPayloadFromPreset(preset, {
        companyId: company?.id,
      });
      const ok = await createShift(payload);
      if (ok) {
        await refreshCoreData();
      }
    } finally {
      setActivatingShiftId(null);
    }
  };

  const handleActivateLeavePreset = async (preset: QuickLeavePreset) => {
    if (leaveActionLockRef.current || activatingLeaveId !== null || isActivatingAllLeaves) {
      return;
    }
    if (!canManage) {
      toast.error("لا تملك صلاحية تعريف سياسات الإجازات");
      return;
    }
    const normalizedName = normalizeLeaveTypeName(preset.nameAr);
    const stillMissing =
      filterMissingLeavePresets(leaveTypes, [preset]).length > 0 &&
      !normalizedExistingLeaveNames.has(normalizedName);
    if (!stillMissing) {
      toast.info(`نوع الإجازة «${preset.nameAr}» مفعّل مسبقاً`);
      return;
    }

    leaveActionLockRef.current = true;
    setActivatingLeaveId(preset.id);
    try {
      const input = buildLeaveTypeInputFromPreset(preset, {
        companyId: company?.id,
        jurisdiction: companyForm.country || company?.country || undefined,
      });
      const ok = await addLeaveType(input);
      if (ok) {
        setActivatedLeaveNames((prev) => {
          const next = new Set(prev);
          next.add(normalizedName);
          return next;
        });
        await refreshCoreData();
      }
    } finally {
      leaveActionLockRef.current = false;
      setActivatingLeaveId(null);
    }
  };

  const handleActivateAllMissingLeaves = async () => {
    if (leaveActionLockRef.current || isActivatingAllLeaves || activatingLeaveId !== null) {
      return;
    }
    if (!canManage) {
      toast.error("لا تملك صلاحية تعريف سياسات الإجازات");
      return;
    }
    const pending = filterMissingLeavePresets(leaveTypes, QUICK_LEAVE_PRESETS).filter(
      (preset) => !normalizedExistingLeaveNames.has(normalizeLeaveTypeName(preset.nameAr)),
    );
    if (pending.length === 0) {
      toast.info("جميع أنواع الإجازات الأساسية مفعّلة بالفعل");
      return;
    }

    leaveActionLockRef.current = true;
    setIsActivatingAllLeaves(true);
    let createdCount = 0;
    const seenInRun = new Set<string>(normalizedExistingLeaveNames);
    try {
      for (const preset of pending) {
        const normalizedName = normalizeLeaveTypeName(preset.nameAr);
        if (seenInRun.has(normalizedName)) continue;
        const input = buildLeaveTypeInputFromPreset(preset, {
          companyId: company?.id,
          jurisdiction: companyForm.country || company?.country || undefined,
        });
        const ok = await addLeaveType(input);
        if (ok) {
          seenInRun.add(normalizedName);
          setActivatedLeaveNames((prev) => {
            const next = new Set(prev);
            next.add(normalizedName);
            return next;
          });
          createdCount += 1;
        }
      }
      if (createdCount > 0) {
        await refreshCoreData();
        toast.success(`تم تفعيل ${createdCount} من سياسات الإجازات الأساسية بنجاح`);
      }
    } finally {
      leaveActionLockRef.current = false;
      setIsActivatingAllLeaves(false);
    }
  };

  const isStepCompleted = (step: WizardStepNumber): boolean => {
    switch (step) {
      case 1:
        return hasCompany;
      case 2:
        return hasOrg;
      case 3:
        return hasShifts;
      case 4:
        return hasLeaves;
      case 5:
        return progress.isFullyConfigured;
    }
  };

  const handlePrevStep = () => {
    setActiveStep((prev) => (prev > 1 ? ((prev - 1) as WizardStepNumber) : prev));
  };

  const handleNextStep = () => {
    setActiveStep((prev) => (prev < 5 ? ((prev + 1) as WizardStepNumber) : prev));
  };

  const activeCountryMeta = COUNTRY_SETUP_PRESETS.find(
    (c) => c.code === companyForm.country,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        data-testid="guided-system-setup-wizard"
        className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl p-0 gap-0 border-border/80"
      >
        {/* Top Gradient Header + 5-Step Progress Stepper */}
        <div className="bg-gradient-to-l from-primary/10 via-primary/5 to-emerald-500/10 border-b border-border/60 px-6 pt-6 pb-5 space-y-5">
          <DialogHeader className="text-right sm:text-right space-y-1.5 pe-6">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="h-9 w-9 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shadow-xs shrink-0">
                <Sparkles className="h-4 w-4" />
              </div>
              <DialogTitle className="text-base md:text-lg font-black text-foreground">
                معالج التهيئة السريعة للنظام (5 خطوات)
              </DialogTitle>
              <Badge
                variant={progress.isFullyConfigured ? "default" : "secondary"}
                className="rounded-full text-[11px] font-bold"
              >
                الجاهزية {progress.percentage}%
              </Badge>
            </div>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              هيّئ متطلبات التشغيل الأساسية في Focus HRMS بسلاسة مع حفظ مباشر وفوري في قاعدة البيانات.
            </DialogDescription>
          </DialogHeader>

          {/* Clickable 5-Step Progress Stepper */}
          <nav
            aria-label="خطوات معالج التهيئة السريعة"
            data-testid="wizard-stepper"
            className="grid grid-cols-5 gap-2"
          >
            {WIZARD_STEPS.map((item) => {
              const Icon = item.icon;
              const isCurrent = activeStep === item.step;
              const completed = isStepCompleted(item.step);

              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setActiveStep(item.step)}
                  aria-current={isCurrent ? "step" : undefined}
                  data-testid={`wizard-step-btn-${item.step}`}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition-all cursor-pointer ${
                    isCurrent
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : completed
                        ? "bg-emerald-500/10 text-emerald-800 border-emerald-500/30 hover:bg-emerald-500/15"
                        : "bg-card/85 text-muted-foreground border-border/70 hover:text-foreground hover:border-primary/40"
                  }`}
                >
                  <div className="flex items-center gap-1">
                    {completed && !isCurrent ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="text-[10px] font-mono font-black">{item.step}</span>
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-bold leading-tight truncate max-w-full">
                    {item.shortAr}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Body Content */}
        <div className="px-6 py-5 space-y-5">
          {!canManage && (
            <div
              data-testid="wizard-readonly-notice"
              className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-800 flex items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                وضع استعراض للقراءة فقط؛ حفظ التعديلات أو تفعيل القوالب محصور بصلاحيات مدير النظام ومدير الموارد البشرية.
              </span>
            </div>
          )}

          {/* ==================== STEP 1: COMPANY PROFILE ==================== */}
          {activeStep === 1 && (
            <div data-testid="wizard-step-1-panel" className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    1. بيانات المنشأة والهوية القانونية
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    اختر الدولة لتعبئة العملة والمنطقة الزمنية تلقائياً ثم احفظ السجل الرسمي للمنشأة.
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={`rounded-full text-[10px] font-bold shrink-0 ${
                    hasCompany
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                      : "bg-amber-500/10 text-amber-700 border-amber-300"
                  }`}
                >
                  {hasCompany ? "مكتمل" : "مطلوب"}
                </Badge>
              </div>

              {/* 7-Country 1-Click Preset Chips */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Globe2 className="h-3.5 w-3.5 text-primary" />
                  <span>قوالب الدول العربية المعتمدة (تعبئة تلقائية بنقرة واحدة)</span>
                </div>
                <div
                  data-testid="wizard-country-presets"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                >
                  {COUNTRY_SETUP_PRESETS.map((preset) => {
                    const isSelected = companyForm.country === preset.code;
                    return (
                      <button
                        key={preset.code}
                        type="button"
                        disabled={!canManage}
                        onClick={() => handleApplyCountryPreset(preset)}
                        data-testid={`wizard-country-chip-${preset.code}`}
                        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-right transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                          isSelected
                            ? "border-primary bg-primary/10 text-primary shadow-xs"
                            : "border-border/80 bg-muted/25 text-foreground hover:border-primary/40 hover:bg-muted/50"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm shrink-0" aria-hidden="true">
                            {preset.flagLabel}
                          </span>
                          <span className="text-[11px] font-bold truncate">
                            {preset.nameAr.replace(/^(المملكة العربية |جمهورية |الإمارات العربية |دولة |سلطنة |مملكة )/, "")}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono font-bold opacity-80 shrink-0">
                          {preset.currency}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Company Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-1.5 text-xs font-bold text-muted-foreground">
                  <span>الاسم القانوني بالعربية *</span>
                  <input
                    type="text"
                    value={companyForm.legalNameAr}
                    disabled={!canManage}
                    onChange={(e) =>
                      setCompanyForm((prev) => ({ ...prev, legalNameAr: e.target.value }))
                    }
                    placeholder="مثال: شركة مدار إكس للحلول التقنية"
                    className="h-10 rounded-2xl border border-border/80 bg-muted/35 px-3 text-xs font-medium text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-bold text-muted-foreground">
                  <span>الاسم القانوني بالإنجليزية</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={companyForm.legalNameEn}
                    disabled={!canManage}
                    onChange={(e) =>
                      setCompanyForm((prev) => ({ ...prev, legalNameEn: e.target.value }))
                    }
                    placeholder="MadarX Enterprise Solutions"
                    className="h-10 rounded-2xl border border-border/80 bg-muted/35 px-3 text-xs font-medium text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-bold text-muted-foreground">
                  <span>رقم السجل التجاري (CR) *</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={companyForm.crNumber}
                    disabled={!canManage}
                    onChange={(e) =>
                      setCompanyForm((prev) => ({ ...prev, crNumber: e.target.value }))
                    }
                    placeholder="1010XXXXXX"
                    className="h-10 rounded-2xl border border-border/80 bg-muted/35 px-3 text-xs font-mono font-medium text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                  />
                </label>

                <label className="flex flex-col gap-1.5 text-xs font-bold text-muted-foreground">
                  <span>الرقم الضريبي (VAT)</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={companyForm.taxNumber}
                    disabled={!canManage}
                    onChange={(e) =>
                      setCompanyForm((prev) => ({ ...prev, taxNumber: e.target.value }))
                    }
                    placeholder="300XXXXXXXXXXXX"
                    className="h-10 rounded-2xl border border-border/80 bg-muted/35 px-3 text-xs font-mono font-medium text-foreground focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
                  />
                </label>
              </div>

              {/* Regional Summary Strip */}
              <div className="rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-muted-foreground font-semibold">الإعداد الإقليمي المطبّق:</span>
                  <Badge variant="outline" className="rounded-full font-bold bg-card">
                    {activeCountryMeta ? `${activeCountryMeta.flagLabel} ${activeCountryMeta.nameAr}` : companyForm.country}
                  </Badge>
                  <Badge variant="outline" className="rounded-full font-mono font-bold bg-card">
                    {companyForm.currency}
                  </Badge>
                  <Badge variant="outline" className="rounded-full font-mono text-[11px] bg-card">
                    {companyForm.timezone}
                  </Badge>
                </div>

                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSavingCompany}
                    onClick={() => handleSaveCompanyQuick(true)}
                    data-testid="wizard-save-company-btn"
                    className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer"
                  >
                    {isSavingCompany ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    حفظ بيانات المنشأة والمتابعة
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* ==================== STEP 2: ORG STRUCTURE & LOCATIONS ==================== */}
          {activeStep === 2 && (
            <div data-testid="wizard-step-2-panel" className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Network className="h-4 w-4 text-primary" />
                    2. الهيكل التنظيمي ومقار العمل
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    يتطلب التشغيل الميداني تعريف إدارة أو قسم واحد على الأقل ومقر عمل واحد مع السياج الجغرافي (GPS).
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={`rounded-full text-[10px] font-bold shrink-0 ${
                    hasOrg
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                      : "bg-amber-500/10 text-amber-700 border-amber-300"
                  }`}
                >
                  {hasOrg ? "مهيّأ بالكامل" : "يحتاج استكمال"}
                </Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                      <Network className="h-4 w-4" />
                    </div>
                    <Badge
                      variant="outline"
                      className={`rounded-full text-[10px] font-bold ${
                        orgUnits.length > 0
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                          : "bg-amber-500/10 text-amber-700 border-amber-300"
                      }`}
                    >
                      {orgUnits.length > 0 ? "جاهز" : "غير مضاف"}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-muted-foreground">الإدارات والأقسام المسجّلة</p>
                    <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                      {orgUnits.length}
                    </p>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    تُستخدم لربط الموظفين بالمدراء المباشرين ومراكز التكلفة وسلاسل الموافقات.
                  </p>
                </div>

                <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <Badge
                      variant="outline"
                      className={`rounded-full text-[10px] font-bold ${
                        workLocations.length > 0
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                          : "bg-amber-500/10 text-amber-700 border-amber-300"
                      }`}
                    >
                      {workLocations.length > 0 ? "جاهز" : "غير مضاف"}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-muted-foreground">مقار العمل والفروع (GPS Geofence)</p>
                    <p className="text-2xl font-black font-mono text-foreground mt-0.5">
                      {workLocations.length}
                    </p>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    تُحدد النطاق الجغرافي المسموح لتسجيل الحضور والانصراف عبر التطبيق.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-black text-foreground">
                    إدارة الإدارات والفروع ومقار العمل من الشاشة الكاملة
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    يمكنك الانتقال مباشرة لتبويب الهيكل التنظيمي لإضافة الأقسام والمقار ثم العودة للمعالج في أي وقت.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => onJumpToTab("org")}
                  data-testid="wizard-jump-org-btn"
                  className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 shrink-0 cursor-pointer"
                >
                  <Network className="h-3.5 w-3.5" />
                  فتح إعداد الهيكل والمقار
                </Button>
              </div>
            </div>
          )}

          {/* ==================== STEP 3: WORK SHIFTS ==================== */}
          {activeStep === 3 && (
            <div data-testid="wizard-step-3-panel" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Clock className="h-4 w-4 text-primary" />
                    3. الورديات الرسمية ومواعيد الدوام
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    فعّل قوالب الورديات القياسية بنقرة واحدة مع فحص تلقائي لمنع التكرار.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`rounded-full text-[11px] font-bold ${
                      hasShifts
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                        : "bg-amber-500/10 text-amber-700 border-amber-300"
                    }`}
                  >
                    المفعّلة حالياً: {shifts.length}
                  </Badge>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onJumpToTab("shifts")}
                    className="rounded-full text-[11px] font-bold h-8 px-3 text-primary cursor-pointer"
                  >
                    إعدادات الورديات المتقدمة
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {QUICK_SHIFT_PRESETS.map((preset) => {
                  const isMissing = missingShiftIds.has(preset.id);
                  const isLoadingItem = activatingShiftId === preset.id;

                  return (
                    <div
                      key={preset.id}
                      data-testid={`wizard-shift-preset-${preset.id}`}
                      className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all ${
                        !isMissing
                          ? "border-emerald-500/35 bg-emerald-500/5"
                          : "border-border/80 bg-card hover:border-primary/40"
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: preset.color }}
                            />
                            <div className="min-w-0">
                              <h4 className="text-xs font-black text-foreground truncate">
                                {preset.nameAr}
                              </h4>
                              <p className="text-[10px] text-muted-foreground font-mono">
                                {preset.code} • {preset.type === "flexible" ? "مرن" : "ثابت"}
                              </p>
                            </div>
                          </div>
                          {!isMissing && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          )}
                        </div>

                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          {preset.descriptionAr}
                        </p>

                        <div className="rounded-xl bg-muted/40 border border-border/60 p-2.5 text-[11px] space-y-1 font-mono">
                          <div className="flex justify-between">
                            <span className="font-sans text-muted-foreground">الدوام:</span>
                            <span className="font-bold text-foreground">
                              {preset.startTime} - {preset.endTime}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-muted-foreground">فترة السماح:</span>
                            <span className="font-bold text-emerald-700">
                              +{preset.graceMinutesArrival} د
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-sans text-muted-foreground">الاستراحة:</span>
                            <span className="font-bold text-foreground">
                              {preset.breakMinutes} دقيقة
                            </span>
                          </div>
                        </div>
                      </div>

                      {!isMissing ? (
                        <Badge
                          variant="outline"
                          className="w-full justify-center py-1.5 rounded-xl bg-emerald-500/10 text-emerald-700 border-emerald-300 text-[11px] font-bold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 ms-1" />
                          مفعّلة في النظام
                        </Badge>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!canManage || isLoadingItem || activatingShiftId !== null}
                          onClick={() => handleActivateShiftPreset(preset)}
                          data-testid={`wizard-activate-shift-${preset.id}`}
                          className="w-full rounded-xl text-[11px] font-bold h-9 gap-1.5 cursor-pointer"
                        >
                          {isLoadingItem ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Zap className="h-3.5 w-3.5" />
                          )}
                          تفعيل الوردية بنقرة واحدة
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== STEP 4: LEAVE POLICIES ==================== */}
          {activeStep === 4 && (
            <div data-testid="wizard-step-4-panel" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <CalendarCheck className="h-4 w-4 text-primary" />
                    4. لائحة وسياسات الإجازات النظامية
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    فعّل الباقة الأساسية كاملة دفعة واحدة أو اختر أنواع الإجازات المناسبة لمنشأتك.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge
                    variant="outline"
                    className={`rounded-full text-[11px] font-bold ${
                      hasLeaves
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                        : "bg-amber-500/10 text-amber-700 border-amber-300"
                    }`}
                  >
                    المفعّلة حالياً: {leaveTypes.length}
                  </Badge>

                  {canManage && missingLeavePresets.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isActivatingAllLeaves || activatingLeaveId !== null}
                      onClick={handleActivateAllMissingLeaves}
                      data-testid="wizard-activate-all-leaves-btn"
                      className="rounded-full text-xs font-bold gap-1.5 h-8 px-3.5 cursor-pointer"
                    >
                      {isActivatingAllLeaves ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      تفعيل الباقة الأساسية دفعة واحدة ({missingLeavePresets.length})
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {QUICK_LEAVE_PRESETS.map((preset) => {
                  const isMissing = missingLeaveIds.has(preset.id);
                  const isLoadingItem = activatingLeaveId === preset.id;

                  return (
                    <div
                      key={preset.id}
                      data-testid={`wizard-leave-preset-${preset.id}`}
                      className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                        !isMissing
                          ? "border-emerald-500/35 bg-emerald-500/5"
                          : "border-border/80 bg-card hover:border-primary/40"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-3 w-3 rounded-full shrink-0"
                              style={{ backgroundColor: preset.color }}
                            />
                            <div className="min-w-0">
                              <h4 className="text-xs font-black text-foreground truncate">
                                {preset.nameAr}
                              </h4>
                              <p className="text-[10px] text-muted-foreground truncate">
                                {preset.nameEn}
                              </p>
                            </div>
                          </div>
                          <Badge
                            variant="secondary"
                            className="rounded-full text-[10px] font-mono font-bold shrink-0"
                          >
                            {preset.maxDaysPerYear} يوم/سنة
                          </Badge>
                        </div>

                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                          {preset.descriptionAr}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="rounded-full text-[10px] bg-card">
                            {preset.isPaid ? "مدفوعة الأجر" : "غير مدفوعة"}
                          </Badge>
                          {preset.allowHalfDay && (
                            <Badge variant="outline" className="rounded-full text-[10px] bg-card">
                              نصف يوم
                            </Badge>
                          )}
                          {preset.requiresAttachment && (
                            <Badge variant="outline" className="rounded-full text-[10px] bg-card">
                              مرفق إلزامي
                            </Badge>
                          )}
                          {preset.carryoverLimit > 0 && (
                            <Badge variant="outline" className="rounded-full text-[10px] bg-card">
                              ترحيل حتى {preset.carryoverLimit} يوم
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-border/50 flex justify-end">
                        {!isMissing ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            مفعّلة مسبقاً
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={
                              !canManage ||
                              isLoadingItem ||
                              activatingLeaveId !== null ||
                              isActivatingAllLeaves
                            }
                            onClick={() => handleActivateLeavePreset(preset)}
                            data-testid={`wizard-activate-leave-${preset.id}`}
                            className="rounded-full text-[11px] font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
                          >
                            {isLoadingItem ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Zap className="h-3 w-3 text-primary" />
                            )}
                            تفعيل الإجازة
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== STEP 5: REVIEW & LAUNCH ==================== */}
          {activeStep === 5 && (
            <div data-testid="wizard-step-5-panel" className="space-y-5">
              <div className="rounded-2xl border border-border/80 bg-gradient-to-l from-primary/5 to-emerald-500/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    <div>
                      <h3 className="text-sm font-black text-foreground">
                        ملخص الجاهزية التشغيلية للنظام
                      </h3>
                      <p className="text-[11px] text-muted-foreground">
                        {progress.isFullyConfigured
                          ? "جميع المتطلبات الأساسية مكتملة والنظام جاهز للانطلاق التشغيلي الكامل."
                          : "يمكنك استكمال أي بند متبقٍ الآن أو الانطلاق للوحة العمليات والعودة لاحقاً."}
                      </p>
                    </div>
                  </div>
                  <span className="text-xl font-black font-mono text-primary">
                    {progress.percentage}%
                  </span>
                </div>

                <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-primary transition-all duration-500"
                    style={{ width: `${progress.percentage}%` }}
                  />
                </div>
              </div>

              {/* 4 Clear Checklist Rows */}
              <div data-testid="wizard-review-checklist" className="space-y-2.5">
                {[
                  {
                    id: "company",
                    title: "بيانات المنشأة والهوية القانونية",
                    detail: hasCompany
                      ? `${company?.legalNameAr} • سجل تجاري ${company?.crNumber}`
                      : "يرجى استكمال الاسم القانوني ورقم السجل التجاري",
                    done: hasCompany,
                    onFix: () => setActiveStep(1),
                    fixLabel: "استكمال الآن",
                  },
                  {
                    id: "org",
                    title: "الهيكل التنظيمي ومقار العمل",
                    detail: `${orgUnits.length} إدارة/قسم • ${workLocations.length} مقر عمل مسجّل`,
                    done: hasOrg,
                    onFix: () => onJumpToTab("org"),
                    fixLabel: "فتح الهيكل والمقار",
                  },
                  {
                    id: "shifts",
                    title: "الورديات الرسمية ومواعيد الدوام",
                    detail: `${shifts.length} وردية عمل مفعّلة`,
                    done: hasShifts,
                    onFix: () => setActiveStep(3),
                    fixLabel: "تفعيل وردية",
                  },
                  {
                    id: "leaves",
                    title: "لائحة وسياسات الإجازات",
                    detail: `${leaveTypes.length} نوع إجازة مفعّل`,
                    done: hasLeaves,
                    onFix: () => setActiveStep(4),
                    fixLabel: "تفعيل الإجازات",
                  },
                ].map((row) => (
                  <div
                    key={row.id}
                    className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${
                      row.done
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-amber-500/30 bg-amber-500/5"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {row.done ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-black text-foreground">{row.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{row.detail}</p>
                      </div>
                    </div>

                    {row.done ? (
                      <Badge
                        variant="outline"
                        className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-300 shrink-0"
                      >
                        مكتمل
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={row.onFix}
                        className="rounded-full text-[11px] font-bold h-8 px-3 shrink-0 cursor-pointer bg-card"
                      >
                        {row.fixLabel}
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="w-full sm:w-auto rounded-full text-xs font-bold h-10 px-5 cursor-pointer"
                >
                  إغلاق والبقاء في مركز الإعدادات
                </Button>
                <Button
                  type="button"
                  onClick={onGoToDashboard}
                  data-testid="wizard-go-to-dashboard-btn"
                  className="w-full sm:w-auto rounded-full text-xs font-bold h-10 px-6 gap-2 cursor-pointer"
                >
                  <Rocket className="h-4 w-4" />
                  الانتقال للوحة العمليات الرئيسية
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Wizard Navigation Bar */}
        <div className="border-t border-border/60 bg-muted/20 px-6 py-3.5 flex items-center justify-between gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={activeStep === 1}
            onClick={handlePrevStep}
            className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer bg-card"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            السابق
          </Button>

          <span className="text-[11px] font-bold text-muted-foreground font-mono">
            الخطوة {activeStep} من 5
          </span>

          {activeStep < 5 ? (
            <Button
              type="button"
              size="sm"
              onClick={handleNextStep}
              data-testid="wizard-next-step-btn"
              className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
            >
              التالي
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={onGoToDashboard}
              className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
            >
              انطلاق الآن
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
