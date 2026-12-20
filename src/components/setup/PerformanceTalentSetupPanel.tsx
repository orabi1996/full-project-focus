import React, { useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Award,
  Target,
  Compass,
  GitFork,
  Layers,
  Plus,
  ExternalLink,
  Calendar,
  BookOpen,
  Play,
  Lock,
  Pencil,
  Archive,
  Sparkles,
  CheckCircle2,
  Loader2,
  PackagePlus,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import {
  usePerformanceCycles,
  usePerformanceMutations,
  useCompetencyFrameworks,
  useCompetencies,
  type PerformanceCycle,
} from "../../lib/domains/performance";
import {
  useCreatePerformanceCycle,
  useUpdatePerformanceCycle,
  useArchivePerformanceCycle,
  useCreateCompetency,
} from "../../lib/data/performance-repository";
import {
  normalizePerformanceLabel,
  getCycleStatusLabelAr,
  getPeriodTypeLabelAr,
  getCompetencyCategoryLabelAr,
  PERFORMANCE_PRESET_DEPARTMENTS,
  PERFORMANCE_COMPETENCY_PRESETS,
  type PerformanceDepartmentKey,
  type PerformancePresetItem,
} from "../../lib/business/performance-tasks-bridge";
import { talentQueryKeys } from "../../lib/query/talent-query-keys";
import {
  fetchCareerPaths,
  fetchTalentPools,
  fetchCriticalRoles,
} from "../../lib/data/talent-repository";

const PERIOD_TYPE_OPTIONS: readonly PerformanceCycle["periodType"][] = [
  "annual",
  "semi_annual",
  "quarterly",
  "probation",
] as const;

function getCycleStatusBadgeClass(status: PerformanceCycle["status"]): string {
  switch (status) {
    case "open":
    case "review_in_progress":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
    case "calibration":
    case "planned":
      return "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "finalized":
      return "border-primary/30 bg-primary/10 text-primary";
    case "archived":
      return "border-border bg-muted text-muted-foreground";
    default:
      return "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300";
  }
}

export const PerformanceTalentSetupPanel: React.FC = () => {
  const navigate = useNavigate();
  const { company, employees, currentRole } = useApp();
  const resolvedCompanyId = company?.id || employees[0]?.subsidiaryId || undefined;
  const companyId = resolvedCompanyId || "default";
  const canManage = canManageModule(currentRole, "performance");

  const mutations = usePerformanceMutations();
  const createCycleMutation = useCreatePerformanceCycle();
  const updateCycleMutation = useUpdatePerformanceCycle();
  const archiveCycleMutation = useArchivePerformanceCycle();
  const createCompetencyMutation = useCreateCompetency();

  const { data: cycles = [], refetch: refetchCycles } = usePerformanceCycles();
  const { data: frameworks = [] } = useCompetencyFrameworks();
  const { data: competencies = [], refetch: refetchCompetencies } = useCompetencies();

  const { data: careerPaths = [] } = useQuery({
    queryKey: talentQueryKeys.careerPaths.list(companyId),
    queryFn: () => fetchCareerPaths(companyId),
    enabled: Boolean(companyId),
  });

  const { data: talentPools = [] } = useQuery({
    queryKey: talentQueryKeys.talentPools.list(companyId),
    queryFn: () => fetchTalentPools(companyId),
    enabled: Boolean(companyId),
  });

  const { data: criticalRoles = [] } = useQuery({
    queryKey: talentQueryKeys.criticalRoles.list(companyId),
    queryFn: () => fetchCriticalRoles(companyId),
    enabled: Boolean(companyId),
  });

  // --------------------------------------------------------------------------
  // Cycle Modal (Dual Add / Edit Mode) + Archive Confirmation State
  // --------------------------------------------------------------------------
  const [isCycleModalOpen, setIsCycleModalOpen] = useState(false);
  const [editingCycle, setEditingCycle] = useState<PerformanceCycle | null>(null);
  const [cycleTitleAr, setCycleTitleAr] = useState("");
  const [cycleTitleEn, setCycleTitleEn] = useState("");
  const [cycleStartDate, setCycleStartDate] = useState("");
  const [cycleEndDate, setCycleEndDate] = useState("");
  const [cyclePeriodType, setCyclePeriodType] =
    useState<PerformanceCycle["periodType"]>("annual");
  const [cycleGoalsWeight, setCycleGoalsWeight] = useState(60);
  const [cycleCompetenciesWeight, setCycleCompetenciesWeight] = useState(40);
  const [cycleAllowPeers, setCycleAllowPeers] = useState(true);
  const [isSubmittingCycle, setIsSubmittingCycle] = useState(false);

  const [archivingCycleTarget, setArchivingCycleTarget] =
    useState<PerformanceCycle | null>(null);
  const [isArchivingCycle, setIsArchivingCycle] = useState(false);

  // Synchronous click locks (prevent rapid double-click duplicates)
  const cycleSubmitLockRef = useRef(false);
  const archiveLockRef = useRef(false);
  const presetActionLockRef = useRef(false);

  // --------------------------------------------------------------------------
  // Department Competency Preset Library State
  // --------------------------------------------------------------------------
  const [selectedPresetDept, setSelectedPresetDept] =
    useState<PerformanceDepartmentKey>(PERFORMANCE_PRESET_DEPARTMENTS[0].key);
  const [locallyActivatedNames, setLocallyActivatedNames] = useState<Set<string>>(
    () => new Set(),
  );
  const [activatingPresetKey, setActivatingPresetKey] = useState<string | null>(null);
  const [isBulkActivatingDept, setIsBulkActivatingDept] = useState(false);

  const existingNormalizedCompetencyNames = useMemo(() => {
    const names = new Set<string>();
    for (const comp of competencies) {
      const norm = normalizePerformanceLabel(comp.titleAr);
      if (norm) names.add(norm);
    }
    for (const localNorm of locallyActivatedNames) {
      names.add(localNorm);
    }
    return names;
  }, [competencies, locallyActivatedNames]);

  const existingCompetencyCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const comp of competencies) {
      const code = String(comp.code ?? "").trim().toUpperCase();
      if (code) codes.add(code);
    }
    return codes;
  }, [competencies]);

  const isPresetActivated = (preset: PerformancePresetItem): boolean => {
    const normName = normalizePerformanceLabel(preset.nameAr);
    const upperCode = preset.code.trim().toUpperCase();
    return (
      existingNormalizedCompetencyNames.has(normName) ||
      existingCompetencyCodes.has(upperCode)
    );
  };

  const activeDepartmentMeta = useMemo(
    () =>
      PERFORMANCE_PRESET_DEPARTMENTS.find((d) => d.key === selectedPresetDept) ??
      PERFORMANCE_PRESET_DEPARTMENTS[0],
    [selectedPresetDept],
  );

  const activeDepartmentPresets = useMemo(
    () =>
      PERFORMANCE_COMPETENCY_PRESETS.filter(
        (preset) => preset.departmentKey === selectedPresetDept,
      ),
    [selectedPresetDept],
  );

  const missingPresetsInSelectedDept = useMemo(
    () => activeDepartmentPresets.filter((preset) => !isPresetActivated(preset)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeDepartmentPresets, existingNormalizedCompetencyNames, existingCompetencyCodes],
  );

  // --------------------------------------------------------------------------
  // Cycle Handlers (Create, Edit, Archive)
  // --------------------------------------------------------------------------
  const resetCycleForm = () => {
    setEditingCycle(null);
    setCycleTitleAr("");
    setCycleTitleEn("");
    setCycleStartDate("");
    setCycleEndDate("");
    setCyclePeriodType("annual");
    setCycleGoalsWeight(60);
    setCycleCompetenciesWeight(40);
    setCycleAllowPeers(true);
  };

  const handleOpenCreateCycle = () => {
    resetCycleForm();
    setIsCycleModalOpen(true);
  };

  const isCycleImmutable = (cycle: PerformanceCycle): boolean =>
    Boolean(
      cycle.isLocked ||
        cycle.status === "finalized" ||
        cycle.status === "archived",
    );

  const handleOpenEditCycle = (cycle: PerformanceCycle) => {
    if (isCycleImmutable(cycle)) {
      toast.error("لا يمكن تعديل دورة تقييم مقفلة أو معتمدة نهائياً أو مؤرشفة");
      return;
    }
    setEditingCycle(cycle);
    setCycleTitleAr(cycle.titleAr);
    setCycleTitleEn(cycle.titleEn || "");
    setCycleStartDate(cycle.startDate);
    setCycleEndDate(cycle.endDate);
    setCyclePeriodType(cycle.periodType);
    setCycleGoalsWeight(cycle.goalsWeightPct);
    setCycleCompetenciesWeight(cycle.competenciesWeightPct);
    setCycleAllowPeers(cycle.allowPeerReviews);
    setIsCycleModalOpen(true);
  };

  const handleCloseCycleModal = (open: boolean) => {
    if (!open && isSubmittingCycle) return;
    setIsCycleModalOpen(open);
    if (!open) {
      resetCycleForm();
    }
  };

  const handleSubmitCycle = async () => {
    if (cycleSubmitLockRef.current) return;

    const trimmedTitleAr = cycleTitleAr.trim();
    const trimmedTitleEn = cycleTitleEn.trim() || trimmedTitleAr;

    if (!trimmedTitleAr || !cycleStartDate || !cycleEndDate) {
      toast.error("يرجى ملء جميع الحقول الإلزامية لدورة التقييم");
      return;
    }
    if (cycleEndDate < cycleStartDate) {
      toast.error("تاريخ نهاية الدورة يجب أن يكون بعد تاريخ البداية");
      return;
    }
    if (
      !Number.isFinite(cycleGoalsWeight) ||
      !Number.isFinite(cycleCompetenciesWeight) ||
      cycleGoalsWeight < 0 ||
      cycleCompetenciesWeight < 0 ||
      cycleGoalsWeight + cycleCompetenciesWeight !== 100
    ) {
      toast.error("مجموع أوزان الأهداف والكفاءات يجب أن يساوي 100%");
      return;
    }

    // Duplicate-name & exact-period guard against active (non-archived) cycles
    const normalizedIncoming = normalizePerformanceLabel(trimmedTitleAr);
    const duplicateCycle = cycles.find((c) => {
      if (c.status === "archived") return false;
      if (editingCycle && c.id === editingCycle.id) return false;
      const sameTitle =
        normalizedIncoming.length > 0 &&
        normalizePerformanceLabel(c.titleAr) === normalizedIncoming;
      const samePeriod =
        c.periodType === cyclePeriodType &&
        c.startDate === cycleStartDate &&
        c.endDate === cycleEndDate;
      return sameTitle || samePeriod;
    });

    if (duplicateCycle) {
      toast.error("توجد دورة تقييم نشطة بنفس الاسم أو نفس الفترة الزمنية مسبقاً");
      return;
    }

    cycleSubmitLockRef.current = true;
    setIsSubmittingCycle(true);
    try {
      if (editingCycle) {
        await updateCycleMutation.mutateAsync({
          id: editingCycle.id,
          companyId: resolvedCompanyId,
          titleAr: trimmedTitleAr,
          titleEn: trimmedTitleEn,
          periodType: cyclePeriodType,
          startDate: cycleStartDate,
          endDate: cycleEndDate,
          goalsWeightPct: cycleGoalsWeight,
          competenciesWeightPct: cycleCompetenciesWeight,
          allowPeerReviews: cycleAllowPeers,
        });
        toast.success("تم تحديث بيانات دورة التقييم بنجاح");
      } else {
        await createCycleMutation.mutateAsync({
          companyId: resolvedCompanyId,
          titleAr: trimmedTitleAr,
          titleEn: trimmedTitleEn,
          periodType: cyclePeriodType,
          startDate: cycleStartDate,
          endDate: cycleEndDate,
          goalsWeightPct: cycleGoalsWeight,
          competenciesWeightPct: cycleCompetenciesWeight,
          allowPeerReviews: cycleAllowPeers,
        });
        toast.success("تم تأسيس دورة التقييم الجديدة بنجاح");
      }

      setIsCycleModalOpen(false);
      resetCycleForm();
      await refetchCycles();
    } catch (err: any) {
      toast.error(
        err?.message ||
          (editingCycle
            ? "تعذر تحديث بيانات دورة التقييم"
            : "تعذر تأسيس دورة التقييم الجديدة"),
      );
    } finally {
      setIsSubmittingCycle(false);
      cycleSubmitLockRef.current = false;
    }
  };

  const handleConfirmArchiveCycle = async () => {
    if (!archivingCycleTarget || archiveLockRef.current) return;
    archiveLockRef.current = true;
    setIsArchivingCycle(true);
    try {
      await archiveCycleMutation.mutateAsync(archivingCycleTarget.id);
      toast.success(`تمت أرشفة دورة «${archivingCycleTarget.titleAr}» بنجاح`);
      setArchivingCycleTarget(null);
      await refetchCycles();
    } catch (err: any) {
      toast.error(err?.message || "تعذر أرشفة دورة التقييم");
    } finally {
      setIsArchivingCycle(false);
      archiveLockRef.current = false;
    }
  };

  // --------------------------------------------------------------------------
  // Competency Preset Handlers (Single + Department Pack)
  // --------------------------------------------------------------------------
  const handleActivatePreset = async (preset: PerformancePresetItem) => {
    if (!canManage || presetActionLockRef.current) return;

    const normalizedName = normalizePerformanceLabel(preset.nameAr);
    if (isPresetActivated(preset)) {
      toast.info(`جدارة «${preset.nameAr}» مفعّلة مسبقاً`);
      return;
    }

    presetActionLockRef.current = true;
    setActivatingPresetKey(preset.key);
    try {
      await createCompetencyMutation.mutateAsync({
        companyId: resolvedCompanyId,
        frameworkId: frameworks[0]?.id ?? null,
        category: preset.category,
        code: preset.code,
        titleAr: preset.nameAr,
        titleEn: preset.nameEn,
        descriptionAr: `${preset.descriptionAr} — المؤشر المستهدف: ${preset.targetMetricAr}`,
        weightPct: preset.defaultWeight,
        behavioralIndicators: [preset.targetMetricAr],
      });

      setLocallyActivatedNames((prev) => {
        const next = new Set(prev);
        next.add(normalizedName);
        return next;
      });
      toast.success(`تم تفعيل جدارة «${preset.nameAr}» بنجاح`);
      await refetchCompetencies();
    } catch (err: any) {
      if (err?.code === "23505" || err?.category === "conflict") {
        setLocallyActivatedNames((prev) => {
          const next = new Set(prev);
          next.add(normalizedName);
          return next;
        });
        toast.info(`جدارة «${preset.nameAr}» مفعّلة مسبقاً في المكتبة`);
      } else {
        toast.error(err?.message || `تعذر تفعيل جدارة «${preset.nameAr}»`);
      }
    } finally {
      setActivatingPresetKey(null);
      presetActionLockRef.current = false;
    }
  };

  const handleActivateDepartmentPack = async () => {
    if (!canManage || presetActionLockRef.current) return;

    const pendingPresets = activeDepartmentPresets.filter(
      (preset) => !isPresetActivated(preset),
    );
    if (pendingPresets.length === 0) {
      toast.info(`جميع جدارات إدارة «${activeDepartmentMeta.nameAr}» مفعّلة مسبقاً`);
      return;
    }

    presetActionLockRef.current = true;
    setIsBulkActivatingDept(true);

    let createdCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (const preset of pendingPresets) {
        const normalizedName = normalizePerformanceLabel(preset.nameAr);
        setActivatingPresetKey(preset.key);
        try {
          await createCompetencyMutation.mutateAsync({
            companyId: resolvedCompanyId,
            frameworkId: frameworks[0]?.id ?? null,
            category: preset.category,
            code: preset.code,
            titleAr: preset.nameAr,
            titleEn: preset.nameEn,
            descriptionAr: `${preset.descriptionAr} — المؤشر المستهدف: ${preset.targetMetricAr}`,
            weightPct: preset.defaultWeight,
            behavioralIndicators: [preset.targetMetricAr],
          });
          createdCount += 1;
          setLocallyActivatedNames((prev) => {
            const next = new Set(prev);
            next.add(normalizedName);
            return next;
          });
        } catch (err: any) {
          if (err?.code === "23505" || err?.category === "conflict") {
            skippedCount += 1;
            setLocallyActivatedNames((prev) => {
              const next = new Set(prev);
              next.add(normalizedName);
              return next;
            });
          } else {
            failedCount += 1;
          }
        }
      }

      await refetchCompetencies();

      if (createdCount > 0 && failedCount === 0) {
        toast.success(
          `تم تفعيل ${createdCount} جدارات ضمن حزمة «${activeDepartmentMeta.nameAr}» بنجاح`,
        );
      } else if (createdCount > 0 && failedCount > 0) {
        toast.warning(
          `تم تفعيل ${createdCount} جدارات وتعذر تفعيل ${failedCount} جدارات`,
        );
      } else if (skippedCount > 0 && failedCount === 0) {
        toast.info(`جميع جدارات حزمة «${activeDepartmentMeta.nameAr}» مفعّلة مسبقاً`);
      } else {
        toast.error(`تعذر تفعيل حزمة جدارات «${activeDepartmentMeta.nameAr}»`);
      }
    } finally {
      setActivatingPresetKey(null);
      setIsBulkActivatingDept(false);
      presetActionLockRef.current = false;
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header Banner */}
      <div className="rounded-3xl border border-primary/20 bg-gradient-to-l from-primary/10 via-card to-card p-6 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge className="bg-primary/15 text-primary border-primary/30 text-xs font-bold">
              حوكمة الأداء والمواهب والتعاقب
            </Badge>
            <Badge variant="outline" className="text-[11px] font-mono">
              {cycles.length} دورة تقييم • {competencies.length} جدارة •{" "}
              {careerPaths.length} مسار وظيفي
            </Badge>
          </div>
          <h2 className="text-lg font-black text-foreground">
            تهيئة دورات الأداء وأطر الكفاءات والمسارات الوظيفية
          </h2>
          <p className="text-xs text-muted-foreground max-w-3xl leading-relaxed">
            ضبط أوزان التقييم بين الأهداف الذكية والكفاءات السلوكية، إدارة دورات
            التقييم السنوية ونصف السنوية، وتحديد أطر الكفاءات والمسارات المهنية
            والمناصب الحرجة. لتسجيل أهداف الموظفين وتنفيذ التقييمات ومعايرة مصفوفة
            9-Box، انتقل إلى شاشات العمليات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManage && (
            <Button
              size="sm"
              data-testid="open-create-cycle-btn"
              onClick={handleOpenCreateCycle}
              className="rounded-xl text-xs font-bold gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              تأسيس دورة تقييم جديدة
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/performance" })}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <ExternalLink className="h-3.5 w-3.5 text-primary" />
            شاشة عمليات تقييم الأداء
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/talent" })}
            className="rounded-xl text-xs font-bold gap-1.5"
          >
            <Compass className="h-3.5 w-3.5 text-primary" />
            شاشة المواهب والتعاقب
          </Button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>دورات الأداء المعتمدة</span>
            <Calendar className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-black text-foreground font-mono">
            {cycles.length}
          </div>
          <p className="text-[11px] text-muted-foreground">
            دورات سنوية وربع سنوية وتجريبية
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>أطر ومكتبة الكفاءات</span>
            <BookOpen className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-foreground font-mono">
            {competencies.length}
          </div>
          <p className="text-[11px] text-muted-foreground">
            موزعة على {frameworks.length} إطار كفاءات قيادي وفني
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>المسارات المهنية</span>
            <GitFork className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-foreground font-mono">
            {careerPaths.length}
          </div>
          <p className="text-[11px] text-muted-foreground">
            مسارات الترقي والتدرج الوظيفي
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs font-bold">
            <span>المناصب الحرجة ومجمعات المواهب</span>
            <Layers className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-foreground font-mono">
            {criticalRoles.length} / {talentPools.length}
          </div>
          <p className="text-[11px] text-muted-foreground">
            مناصب حرجة ومجمعات قيادات
          </p>
        </div>
      </div>

      {/* Section 1: Performance Cycles Governance */}
      <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" />
              حوكمة دورات تقييم الأداء وأوزان الاحتساب
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              تحديد الفترات الزمنية ونسب التوزيع بين الأهداف الفردية (OKRs)
              والكفاءات السلوكية وتفعيل تقييم الزملاء 360°
            </p>
          </div>
        </div>

        {cycles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center space-y-2">
            <p className="text-xs font-bold text-foreground">
              لا توجد دورات تقييم أداء مسجلة حالياً
            </p>
            <p className="text-[11px] text-muted-foreground">
              ابدأ بتأسيس أول دورة تقييم سنوية أو ربع سنوية لتفعيل التقييمات
              والأهداف الذكية.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {cycles.map((cycle) => {
              const immutable = isCycleImmutable(cycle);
              const isArchived = cycle.status === "archived";

              return (
                <div
                  key={cycle.id}
                  data-testid={`cycle-card-${cycle.id}`}
                  className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h4 className="text-xs font-black text-foreground truncate">
                          {cycle.titleAr}
                        </h4>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className="text-[10px] font-bold bg-card"
                          >
                            {getPeriodTypeLabelAr(cycle.periodType)}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {cycle.startDate} → {cycle.endDate}
                          </span>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold shrink-0 ${getCycleStatusBadgeClass(
                          cycle.status,
                        )}`}
                      >
                        {getCycleStatusLabelAr(cycle.status)}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-card p-2.5 rounded-xl border border-border/60">
                      <div>
                        <span className="text-muted-foreground block">
                          وزن الأهداف:
                        </span>
                        <span className="font-black text-primary font-mono">
                          {cycle.goalsWeightPct}%
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">
                          وزن الكفاءات:
                        </span>
                        <span className="font-black text-emerald-600 font-mono">
                          {cycle.competenciesWeightPct}%
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-1 border-t border-border/60">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        تقييم 360° للزملاء:{" "}
                        <strong className="text-foreground">
                          {cycle.allowPeerReviews ? "مفعّل" : "غير مفعّل"}
                        </strong>
                      </span>
                      {canManage && cycle.status === "draft" && (
                        <button
                          type="button"
                          onClick={() =>
                            mutations.launchCycle(cycle.id).then(() => refetchCycles())
                          }
                          className="text-primary font-bold hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="h-3 w-3" />
                          إطلاق الدورة
                        </button>
                      )}
                      {canManage &&
                        (cycle.status === "open" ||
                          cycle.status === "review_in_progress") && (
                          <button
                            type="button"
                            onClick={() =>
                              mutations
                                .finalizeCycle(cycle.id)
                                .then(() => refetchCycles())
                            }
                            className="text-amber-600 font-bold hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Lock className="h-3 w-3" />
                            إقفال نهائي
                          </button>
                        )}
                    </div>

                    {canManage && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`edit-cycle-btn-${cycle.id}`}
                          disabled={immutable}
                          title={
                            immutable
                              ? "لا يمكن تعديل دورة مقفلة أو معتمدة نهائياً أو مؤرشفة"
                              : "تعديل بيانات دورة التقييم"
                          }
                          onClick={() => handleOpenEditCycle(cycle)}
                          className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Pencil className="h-3 w-3" />
                          تعديل
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`archive-cycle-btn-${cycle.id}`}
                          disabled={isArchived}
                          title={
                            isArchived
                              ? "الدورة مؤرشفة مسبقاً"
                              : "أرشفة دورة التقييم"
                          }
                          onClick={() => setArchivingCycleTarget(cycle)}
                          className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Archive className="h-3 w-3" />
                          أرشفة
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: One-Click Department Competency Preset Library */}
      <div
        data-testid="performance-preset-library"
        className="rounded-3xl border border-primary/20 bg-gradient-to-l from-primary/5 via-card to-card p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-black text-foreground">
                  مكتبة قوالب الجدارات حسب الإدارات
                </h3>
                <Badge
                  variant="outline"
                  className="text-[10px] font-bold rounded-full border-primary/30 text-primary bg-primary/5"
                >
                  {PERFORMANCE_COMPETENCY_PRESETS.length} جدارة جاهزة للتفعيل الفوري
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                اختر الإدارة ثم فعّل الجدارات الفردية بنقرة واحدة أو فعّل كامل حزمة
                الإدارة دفعة واحدة مع منع التكرار تلقائياً.
              </p>
            </div>
          </div>

          {canManage && (
            <Button
              type="button"
              size="sm"
              data-testid="activate-dept-pack-btn"
              disabled={
                isBulkActivatingDept ||
                Boolean(activatingPresetKey) ||
                missingPresetsInSelectedDept.length === 0
              }
              onClick={() => void handleActivateDepartmentPack()}
              className="rounded-xl text-xs font-bold gap-1.5 shrink-0"
            >
              {isBulkActivatingDept ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : missingPresetsInSelectedDept.length === 0 ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <PackagePlus className="h-3.5 w-3.5" />
              )}
              {missingPresetsInSelectedDept.length === 0
                ? "تم تفعيل كامل حزمة الإدارة"
                : `تفعيل حزمة جدارات الإدارة دفعة واحدة (${missingPresetsInSelectedDept.length})`}
            </Button>
          )}
        </div>

        {/* Department Filter Pills */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="تصفية قوالب الجدارات حسب الإدارة"
        >
          {PERFORMANCE_PRESET_DEPARTMENTS.map((dept) => {
            const deptPresets = PERFORMANCE_COMPETENCY_PRESETS.filter(
              (p) => p.departmentKey === dept.key,
            );
            const activatedCount = deptPresets.filter((p) =>
              isPresetActivated(p),
            ).length;
            const isSelected = selectedPresetDept === dept.key;

            return (
              <button
                key={dept.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`preset-dept-tab-${dept.key}`}
                onClick={() => setSelectedPresetDept(dept.key)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border/80 bg-card text-foreground hover:border-primary/40 hover:bg-primary/5"
                }`}
              >
                <span>{dept.nameAr}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                    isSelected
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {activatedCount}/{deptPresets.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Preset Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {activeDepartmentPresets.map((preset) => {
            const alreadyActivated = isPresetActivated(preset);
            const isActivatingThis = activatingPresetKey === preset.key;
            const isBusy =
              isBulkActivatingDept || Boolean(activatingPresetKey);

            return (
              <div
                key={preset.key}
                data-testid={`preset-card-${preset.key}`}
                className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                  alreadyActivated
                    ? "border-emerald-500/35 bg-emerald-500/5"
                    : "border-border/80 bg-card hover:border-primary/40 shadow-xs"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <h4 className="text-xs font-black text-foreground">
                        {preset.nameAr}
                      </h4>
                      <p className="text-[11px] text-muted-foreground font-mono truncate">
                        {preset.nameEn}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-bold bg-background"
                      >
                        {getCompetencyCategoryLabelAr(preset.category)}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-[10px] font-mono font-black border-primary/30 text-primary bg-primary/5"
                      >
                        {preset.defaultWeight}%
                      </Badge>
                    </div>
                  </div>

                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {preset.descriptionAr}
                  </p>

                  <div className="rounded-xl bg-muted/40 border border-border/60 px-3 py-2 text-[11px]">
                    <span className="font-bold text-foreground">
                      المؤشر المستهدف:{" "}
                    </span>
                    <span className="text-muted-foreground">
                      {preset.targetMetricAr}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {preset.code}
                  </span>

                  {alreadyActivated ? (
                    <Badge
                      data-testid={`preset-activated-badge-${preset.key}`}
                      className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[11px] font-bold gap-1"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      مفعّلة مسبقاً
                    </Badge>
                  ) : canManage ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid={`activate-preset-btn-${preset.key}`}
                      disabled={isBusy}
                      onClick={() => void handleActivatePreset(preset)}
                      className="h-7 rounded-xl px-3 text-[11px] font-bold gap-1.5 border-primary/40 text-primary hover:bg-primary hover:text-primary-foreground"
                    >
                      {isActivatingThis ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                      {isActivatingThis ? "جاري التفعيل..." : "تفعيل الجدارة"}
                    </Button>
                  ) : (
                    <Badge variant="outline" className="text-[10px]">
                      للعرض فقط
                    </Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Competency Matrix & Career Paths */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-600" />
              مكتبة الكفاءات السلوكية والقيادية ({competencies.length})
            </h3>
          </div>
          {competencies.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              لا توجد جدارات مفعّلة بعد — استخدم مكتبة قوالب الجدارات أعلاه للتفعيل
              الفوري.
            </div>
          ) : (
            <div className="divide-y divide-border max-h-72 overflow-y-auto">
              {competencies.map((comp) => (
                <div
                  key={comp.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-foreground truncate">
                      {comp.titleAr}
                    </div>
                    <div className="text-[11px] text-muted-foreground line-clamp-1">
                      {comp.descriptionAr || comp.titleEn}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {getCompetencyCategoryLabelAr(comp.category)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <GitFork className="h-4 w-4 text-indigo-600" />
              المسارات المهنية المعتمدة ({careerPaths.length})
            </h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate({ to: "/talent" })}
              className="h-7 text-[11px] font-bold text-primary"
            >
              إدارة في شاشة المواهب
            </Button>
          </div>
          <div className="divide-y divide-border max-h-72 overflow-y-auto">
            {careerPaths.map((path) => (
              <div
                key={path.id}
                className="py-2.5 flex items-center justify-between text-xs"
              >
                <div>
                  <div className="font-bold text-foreground">{path.titleAr}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {path.jobFamily || path.titleEn} • {path.steps?.length || 0}{" "}
                    مستويات تدرج
                  </div>
                </div>
                <Badge variant="outline" className="text-[10px] font-mono">
                  {path.code}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Dual-Mode Add / Edit Performance Cycle Modal */}
      <Dialog open={isCycleModalOpen} onOpenChange={handleCloseCycleModal}>
        <DialogContent
          data-testid="cycle-modal-dialog"
          className="max-w-2xl rounded-3xl p-6"
          dir="rtl"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-black">
              {editingCycle
                ? "تعديل دورة تقييم الأداء"
                : "تأسيس دورة تقييم أداء جديدة"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingCycle
                ? "تحديث الفترة الزمنية وأوزان احتساب الأهداف والجدارات وإعدادات تقييم الزملاء 360° للدورة."
                : "تحديد الفترة الزمنية ونوع الدورة وأوزان احتساب الأهداف والكفاءات المعتمدة."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  اسم الدورة (عربي) <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  value={cycleTitleAr}
                  onChange={(e) => setCycleTitleAr(e.target.value)}
                  placeholder="مثال: التقييم السنوي للعام 2026"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  اسم الدورة (إنجليزي)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={cycleTitleEn}
                  onChange={(e) => setCycleTitleEn(e.target.value)}
                  placeholder="e.g. Annual Performance Review 2026"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs text-left"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  نوع فترة التقييم
                </label>
                <select
                  value={cyclePeriodType}
                  onChange={(e) =>
                    setCyclePeriodType(
                      e.target.value as PerformanceCycle["periodType"],
                    )
                  }
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs"
                >
                  {PERIOD_TYPE_OPTIONS.map((period) => (
                    <option key={period} value={period}>
                      {getPeriodTypeLabelAr(period)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center justify-between gap-3 rounded-xl border border-input bg-muted/20 px-3 py-2.5 text-xs cursor-pointer">
                  <span className="font-bold text-foreground">
                    تفعيل تقييم الزملاء 360°
                  </span>
                  <input
                    type="checkbox"
                    checked={cycleAllowPeers}
                    onChange={(e) => setCycleAllowPeers(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  تاريخ البداية <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  value={cycleStartDate}
                  onChange={(e) => setCycleStartDate(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  تاريخ النهاية <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  value={cycleEndDate}
                  onChange={(e) => setCycleEndDate(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  وزن الأهداف (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cycleGoalsWeight}
                  onChange={(e) => {
                    const clamped = Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 0),
                    );
                    setCycleGoalsWeight(clamped);
                    setCycleCompetenciesWeight(100 - clamped);
                  }}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1.5">
                  وزن الكفاءات (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={cycleCompetenciesWeight}
                  onChange={(e) => {
                    const clamped = Math.max(
                      0,
                      Math.min(100, Number(e.target.value) || 0),
                    );
                    setCycleCompetenciesWeight(clamped);
                    setCycleGoalsWeight(100 - clamped);
                  }}
                  className="w-full rounded-xl border border-input bg-background px-3 py-2.5 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmittingCycle}
              onClick={() => handleCloseCycleModal(false)}
              className="rounded-xl text-xs font-bold"
            >
              إلغاء
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="submit-cycle-modal-btn"
              disabled={isSubmittingCycle}
              onClick={() => void handleSubmitCycle()}
              className="rounded-xl text-xs font-bold gap-1.5"
            >
              {isSubmittingCycle && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {editingCycle ? "حفظ التعديلات" : "حفظ وتأسيس الدورة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Archive Cycle Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(archivingCycleTarget)}
        onOpenChange={(open) => {
          if (!open && !isArchivingCycle) {
            setArchivingCycleTarget(null);
          }
        }}
      >
        <AlertDialogContent
          data-testid="archive-cycle-confirm-dialog"
          dir="rtl"
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-black">
              تأكيد أرشفة دورة التقييم
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed">
              هل أنت متأكد من أرشفة دورة «{archivingCycleTarget?.titleAr}»؟ سيتم
              نقل الدورة إلى حالة «{getCycleStatusLabelAr("archived")}» ولن تكون
              قابلة للتعديل أو إطلاق تقييمات جديدة، مع الاحتفاظ بسجلاتها للتدقيق.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={isArchivingCycle}
              className="rounded-xl text-xs font-bold"
            >
              إلغاء
            </AlertDialogCancel>
            <AlertDialogAction
              data-testid="confirm-archive-cycle-btn"
              disabled={isArchivingCycle}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmArchiveCycle();
              }}
              className="rounded-xl text-xs font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-1.5"
            >
              {isArchivingCycle && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              تأكيد الأرشفة
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
