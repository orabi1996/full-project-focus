// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5 TRACK 2 UI: KSA 2026 COMPLIANCE RADAR & SSOC QUOTAS PANEL
// src/components/country-packs/Ksa2026ComplianceRadarPanel.tsx
// ============================================================================

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  Landmark,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import {
  SSOC_2026_SECTOR_QUOTAS,
  evaluateMhrsdViolationRisks,
  evaluateSsocSectorQuotas,
  resolveEstablishmentClass,
  type EstablishmentClass,
  type KsaComplianceEmployeeInput,
  type MhrsdViolationSeverity,
} from "../../lib/domains/country-packs";
import {
  SAUDI_BANK_WPS_TEMPLATES,
  type SaudiWpsBankKey,
} from "../../lib/utils/export-helpers";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export interface Ksa2026ComplianceRadarPanelProps {
  onOpenWpsModal?: () => void;
}

const ESTABLISHMENT_CLASS_OPTIONS: ReadonlyArray<{
  value: EstablishmentClass;
  labelAr: string;
  rangeAr: string;
}> = [
  { value: "A", labelAr: "الفئة أ", rangeAr: "50+ موظف" },
  { value: "B", labelAr: "الفئة ب", rangeAr: "21–49 موظف" },
  { value: "C", labelAr: "الفئة ج", rangeAr: "≤ 20 موظف" },
];

const SEVERITY_META: Record<
  MhrsdViolationSeverity,
  {
    labelAr: string;
    badgeClass: string;
    cardBorderClass: string;
    iconClass: string;
  }
> = {
  critical: {
    labelAr: "حرج",
    badgeClass:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
    cardBorderClass:
      "border-red-500/30 bg-red-50/40 dark:bg-red-950/20",
    iconClass: "text-red-600 dark:text-red-400",
  },
  high: {
    labelAr: "مرتفع",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    cardBorderClass:
      "border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/20",
    iconClass: "text-amber-600 dark:text-amber-400",
  },
  medium: {
    labelAr: "متوسط",
    badgeClass:
      "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
    cardBorderClass:
      "border-sky-500/30 bg-sky-50/40 dark:bg-sky-950/20",
    iconClass: "text-sky-600 dark:text-sky-400",
  },
};

function formatSar(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")} ر.س`;
}

export function Ksa2026ComplianceRadarPanel({
  onOpenWpsModal,
}: Ksa2026ComplianceRadarPanelProps) {
  const {
    employees = [],
    employeeDocs = [],
    payrollDetails = [],
    company,
  } = useApp();

  const activeEmployees = useMemo(
    () => employees.filter((emp) => emp.status !== "terminated"),
    [employees],
  );

  const autoEstablishmentClass = useMemo(
    () => resolveEstablishmentClass(activeEmployees.length),
    [activeEmployees.length],
  );

  const [manualClass, setManualClass] = useState<EstablishmentClass | null>(
    null,
  );
  const selectedClass: EstablishmentClass =
    manualClass ?? autoEstablishmentClass;

  const [selectedBankKey, setSelectedBankKey] =
    useState<SaudiWpsBankKey>("alrajhi");
  const [referenceTimestampMs] = useState<number>(() => Date.now());

  const complianceEmployees = useMemo<KsaComplianceEmployeeInput[]>(() => {
    return activeEmployees.map((emp) => {
      const combinedTitle = [emp.jobTitleAr, emp.jobTitleEn]
        .filter((part): part is string => Boolean(part && part.trim()))
        .join(" ");

      return {
        id: emp.id,
        nationality: emp.nationality,
        nationalId: emp.nationalIdOrIqama,
        sectorKey: emp.sector ?? null,
        department: emp.departmentName ?? emp.mainDepartment ?? null,
        jobTitle: combinedTitle || null,
        basicSalary: emp.basicSalary,
        housingAllowance: emp.housingAllowance ?? 0,
        totalSalary: emp.totalSalary,
        iban: emp.iban ?? "",
        wpsEnrolled: emp.paymentMethod === "cash" ? false : undefined,
        qiwaContractAuthenticated:
          emp.qiwaContractNo !== undefined
            ? Boolean(emp.qiwaContractNo.trim())
            : undefined,
        gosiRegistered:
          typeof emp.isGosiEnrolled === "boolean"
            ? emp.isGosiEnrolled
            : emp.gosiNumber !== undefined
              ? Boolean(emp.gosiNumber.trim())
              : undefined,
        probationDays:
          typeof emp.probationDays === "number" ? emp.probationDays : undefined,
        status: emp.status,
      };
    });
  }, [activeEmployees]);

  const expiringOrExpiredDocsCount = useMemo(() => {
    const activeIds = new Set(activeEmployees.map((emp) => emp.id));
    const thirtyDaysAheadMs = referenceTimestampMs + 30 * 24 * 60 * 60 * 1000;

    return employeeDocs.filter((doc) => {
      if (doc.status === "archived") return false;
      if (
        activeIds.size > 0 &&
        doc.employeeId &&
        !activeIds.has(doc.employeeId)
      ) {
        return false;
      }
      if (doc.status === "expired" || doc.status === "expiring_soon") {
        return true;
      }
      if (doc.expiryDate) {
        const expiryMs = Date.parse(doc.expiryDate);
        if (Number.isFinite(expiryMs) && expiryMs <= thirtyDaysAheadMs) {
          return true;
        }
      }
      return false;
    }).length;
  }, [employeeDocs, activeEmployees, referenceTimestampMs]);

  const article93BreachCount = useMemo(() => {
    const breachedEmployeeIds = new Set<string>();
    for (const detail of payrollDetails) {
      if (
        detail.grossSalary > 0 &&
        detail.totalDeductions / detail.grossSalary > 0.5
      ) {
        breachedEmployeeIds.add(detail.employeeId);
      }
    }
    return breachedEmployeeIds.size;
  }, [payrollDetails]);

  const riskEvaluation = useMemo(
    () =>
      evaluateMhrsdViolationRisks({
        employees: complianceEmployees,
        expiringOrExpiredDocsCount,
        article93BreachCount,
        establishmentClass: selectedClass,
      }),
    [
      complianceEmployees,
      expiringOrExpiredDocsCount,
      article93BreachCount,
      selectedClass,
    ],
  );

  const sectorQuotas = useMemo(
    () => evaluateSsocSectorQuotas(complianceEmployees),
    [complianceEmployees],
  );

  const scoreTone = useMemo(() => {
    if (riskEvaluation.complianceScorePct >= 85) {
      return {
        labelAr: "جاهزية امتثال عالية",
        textClass: "text-emerald-600 dark:text-emerald-400",
        barClass: "bg-emerald-500",
        badgeClass:
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      };
    }
    if (riskEvaluation.complianceScorePct >= 60) {
      return {
        labelAr: "يتطلب معالجة وقائية",
        textClass: "text-amber-600 dark:text-amber-400",
        barClass: "bg-amber-500",
        badgeClass:
          "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
      };
    }
    return {
      labelAr: "مخاطر غرامات مرتفعة",
      textClass: "text-red-600 dark:text-red-400",
      barClass: "bg-red-500",
      badgeClass:
        "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
    };
  }, [riskEvaluation.complianceScorePct]);

  const bankTemplates = useMemo(
    () => Object.values(SAUDI_BANK_WPS_TEMPLATES),
    [],
  );
  const activeBankTemplate = SAUDI_BANK_WPS_TEMPLATES[selectedBankKey];
  const sampleWpsFileName = useMemo(() => {
    const estId = company?.crNumber?.replace(/\D/g, "") || "7001234567";
    const refDate = new Date(referenceTimestampMs);
    const ym = `${refDate.getFullYear()}${String(refDate.getMonth() + 1).padStart(2, "0")}`;
    return activeBankTemplate.formatFileName(estId, ym);
  }, [activeBankTemplate, company?.crNumber, referenceTimestampMs]);

  const totalSectorGap = useMemo(
    () => sectorQuotas.reduce((sum, item) => sum + item.gapCount, 0),
    [sectorQuotas],
  );

  return (
    <section
      dir="rtl"
      data-testid="ksa-2026-compliance-radar"
      className="rounded-2xl border bg-card shadow-xs overflow-hidden space-y-5 p-5"
    >
      {/* Top Header + Establishment Class Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Radar className="h-5 w-5" />
            </div>
            <h2 className="text-base sm:text-lg font-bold text-foreground">
              رادار الامتثال السعودي 2026 وحصص التوطين المهني (SSOC)
            </h2>
            <Badge
              variant="outline"
              className="text-[10px] font-mono border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
            >
              قرار وزاري 112377 • MHRSD 2026
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            تقييم حي ومباشر لامتثال {activeEmployees.length} موظف نشط و{" "}
            {employeeDocs.length} وثيقة موظف وفق فئة المنشأة ونسب التوطين
            القطاعية وقوالب حماية الأجور للبنوك السعودية.
          </p>
        </div>

        {/* Establishment Class Switcher */}
        <div className="flex flex-col sm:items-end gap-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Building2 className="h-3.5 w-3.5 text-primary" />
            <span className="font-semibold">تصنيف فئة المنشأة للغرامات:</span>
            {manualClass === null ? (
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                تلقائي ({autoEstablishmentClass})
              </Badge>
            ) : (
              <button
                type="button"
                onClick={() => setManualClass(null)}
                className="text-[10px] font-semibold text-primary hover:underline"
              >
                إعادة للتلقائي ({autoEstablishmentClass})
              </button>
            )}
          </div>
          <div
            role="group"
            aria-label="تصنيف فئة المنشأة"
            className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border bg-muted/40 p-1"
          >
            {ESTABLISHMENT_CLASS_OPTIONS.map((option) => {
              const isSelected = selectedClass === option.value;
              return (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={isSelected ? "default" : "ghost"}
                  aria-pressed={isSelected}
                  data-testid={`establishment-class-${option.value}`}
                  onClick={() => setManualClass(option.value)}
                  className="h-7 px-2.5 text-xs gap-1"
                >
                  <span className="font-bold">{option.labelAr}:</span>
                  <span className="opacity-90">{option.rangeAr}</span>
                </Button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 1. Overall Compliance Score % + Total Estimated Decision 112377 Fine Exposure */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Compliance Score Card */}
        <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">
              مؤشر الامتثال العام 2026
            </span>
            <Badge variant="outline" className={`text-[10px] ${scoreTone.badgeClass}`}>
              {scoreTone.labelAr}
            </Badge>
          </div>
          <div className="flex items-baseline justify-between">
            <span
              data-testid="ksa-compliance-score"
              className={`text-3xl font-black font-mono ${scoreTone.textClass}`}
            >
              {riskEvaluation.complianceScorePct}%
            </span>
            <span className="text-[11px] text-muted-foreground">
              فئة المنشأة:{" "}
              <strong className="text-foreground font-mono">
                {riskEvaluation.establishmentClass}
              </strong>
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${scoreTone.barClass}`}
              style={{ width: `${Math.min(100, Math.max(0, riskEvaluation.complianceScorePct))}%` }}
            />
          </div>
        </div>

        {/* Decision 112377 Total Fine Exposure Card */}
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">
              التعرض المالي المقدر (قرار 112377)
            </span>
            <ShieldAlert
              className={`h-4 w-4 ${
                riskEvaluation.totalEstimatedExposureSar > 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-600 dark:text-emerald-400"
              }`}
            />
          </div>
          <div
            data-testid="ksa-fine-exposure"
            className={`text-2xl font-black font-mono ${
              riskEvaluation.totalEstimatedExposureSar > 0
                ? "text-red-600 dark:text-red-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {formatSar(riskEvaluation.totalEstimatedExposureSar)}
          </div>
          <p className="text-[11px] text-muted-foreground">
            مبني على جدول الغرامات المتدرج للفئة{" "}
            <strong className="text-foreground">
              {selectedClass === "A" ? "أ" : selectedClass === "B" ? "ب" : "ج"}
            </strong>{" "}
            بإجمالي{" "}
            <strong className="font-mono text-foreground">
              {riskEvaluation.totalViolationsCount}
            </strong>{" "}
            حالة مرصودة.
          </p>
        </div>

        {/* Workforce & Document Snapshot Card */}
        <div className="rounded-xl border bg-muted/20 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">
              ملخص نطاق الفحص الفوري
            </span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-0.5 text-center">
            <div className="rounded-lg border bg-card p-2">
              <span className="block text-base font-black font-mono text-foreground">
                {activeEmployees.length}
              </span>
              <span className="text-[10px] text-muted-foreground">
                موظف نشط
              </span>
            </div>
            <div className="rounded-lg border bg-card p-2">
              <span
                className={`block text-base font-black font-mono ${
                  expiringOrExpiredDocsCount > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {expiringOrExpiredDocsCount}
              </span>
              <span className="text-[10px] text-muted-foreground">
                وثيقة منتهية/قريبة
              </span>
            </div>
            <div className="rounded-lg border bg-card p-2">
              <span
                className={`block text-base font-black font-mono ${
                  totalSectorGap > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {totalSectorGap}
              </span>
              <span className="text-[10px] text-muted-foreground">
                فجوة توطين SSOC
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Live Violation Risk Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            بطاقات مخاطر المخالفات النظامية الفورية (MHRSD)
          </h3>
          <Badge variant="outline" className="text-[11px] font-mono">
            {riskEvaluation.risks.length} بند خطر نشط
          </Badge>
        </div>

        {riskEvaluation.risks.length === 0 ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 flex items-center gap-3 text-xs text-emerald-900 dark:text-emerald-200">
            <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <strong className="block font-bold">
                لا توجد مخالفات نظامية مرصودة حالياً
              </strong>
              <p className="text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                جميع المؤشرات المفحوصة للوثائق، حماية الأجور، قوى، التأمينات،
                ونسب التوطين المهني متوافقة مع ضوابط القرار الوزاري 112377.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {riskEvaluation.risks.map((risk) => {
              const meta = SEVERITY_META[risk.severity];
              return (
                <div
                  key={risk.code}
                  data-testid={`risk-card-${risk.code}`}
                  className={`rounded-xl border p-4 space-y-2.5 ${meta.cardBorderClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {risk.severity === "critical" ? (
                        <AlertOctagon
                          className={`h-4 w-4 mt-0.5 shrink-0 ${meta.iconClass}`}
                        />
                      ) : risk.severity === "high" ? (
                        <AlertTriangle
                          className={`h-4 w-4 mt-0.5 shrink-0 ${meta.iconClass}`}
                        />
                      ) : (
                        <Info
                          className={`h-4 w-4 mt-0.5 shrink-0 ${meta.iconClass}`}
                        />
                      )}
                      <div>
                        <h4 className="text-xs font-bold text-foreground leading-snug">
                          {risk.titleAr}
                        </h4>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {risk.code}
                        </span>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] shrink-0 ${meta.badgeClass}`}
                    >
                      {meta.labelAr}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-md border bg-card/80 px-2 py-0.5 font-mono">
                      الحالات المتأثرة:{" "}
                      <strong className="text-foreground">
                        {risk.affectedCount}
                      </strong>
                    </span>
                    <span className="rounded-md border bg-card/80 px-2 py-0.5 font-mono">
                      غرامة الحالة:{" "}
                      <strong className="text-foreground">
                        {formatSar(risk.finePerViolationSar)}
                      </strong>
                    </span>
                    <span className="rounded-md border bg-card/80 px-2 py-0.5 font-mono text-red-700 dark:text-red-400 font-bold">
                      التعرض المقدر: {formatSar(risk.estimatedTotalExposureSar)}
                    </span>
                  </div>

                  <div className="rounded-lg bg-card/80 border p-2.5 text-[11px] text-muted-foreground leading-relaxed">
                    <strong className="text-foreground ml-1">
                      الإجراء التصحيحي:
                    </strong>
                    {risk.remediationAr}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. 2026 SSOC Sector Quotas Table */}
      <div className="border rounded-xl bg-card overflow-hidden">
        <div className="p-3.5 border-b bg-muted/40 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-foreground">
              جدول نسب التوطين المهني للقطاعات الخمسة (SSOC 2026)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              الهندسة 30% • المبيعات والتسويق 60% • المشتريات 70% • المالية
              والمحاسبة 50% • الدعم الإداري والموارد البشرية 100%
            </p>
          </div>
          <Badge variant="outline" className="text-[11px] font-mono">
            5 قطاعات مشمولة بالتوطين
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-muted/50 text-muted-foreground font-semibold border-b">
              <tr>
                <th className="p-3">القطاع المهني (SSOC 2026)</th>
                <th className="p-3">إجمالي الموظفين</th>
                <th className="p-3">السعوديون</th>
                <th className="p-3">النسبة الفعلية</th>
                <th className="p-3">المستهدف 2026</th>
                <th className="p-3">فجوة التوظيف</th>
                <th className="p-3">حالة الامتثال</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sectorQuotas.map((sector) => {
                const rule = SSOC_2026_SECTOR_QUOTAS[sector.sectorKey];
                const barWidth = Math.min(100, Math.max(0, sector.actualPct));
                return (
                  <tr
                    key={sector.sectorKey}
                    data-testid={`ssoc-row-${sector.sectorKey}`}
                    className="hover:bg-muted/30"
                  >
                    <td className="p-3">
                      <span className="font-bold text-foreground block">
                        {sector.sectorNameAr}
                      </span>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {rule.sectorNameEn}
                      </span>
                    </td>
                    <td className="p-3 font-mono font-semibold">
                      {sector.totalInSector}
                    </td>
                    <td className="p-3 font-mono font-semibold text-primary">
                      {sector.saudiInSector}
                    </td>
                    <td className="p-3 min-w-[130px]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`font-mono font-bold ${
                            sector.totalInSector === 0
                              ? "text-muted-foreground"
                              : sector.compliant
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {sector.actualPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            sector.totalInSector === 0
                              ? "bg-muted-foreground/30"
                              : sector.compliant
                                ? "bg-emerald-500"
                                : "bg-red-500"
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </td>
                    <td className="p-3 font-mono font-bold text-foreground">
                      {sector.requiredPct}%
                    </td>
                    <td className="p-3 font-mono">
                      {sector.gapCount > 0 ? (
                        <span className="font-bold text-red-600 dark:text-red-400">
                          +{sector.gapCount} سعودي
                        </span>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                    <td className="p-3">
                      {sector.totalInSector === 0 ? (
                        <Badge
                          variant="secondary"
                          className="text-[10px] font-semibold"
                        >
                          لا يوجد موظفون
                        </Badge>
                      ) : sector.compliant ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          متوافق
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] gap-1 border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          عجز توطين
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Compact 7 Saudi Banks WPS Selector Badge Preview */}
      <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-primary" />
            <h3 className="text-xs sm:text-sm font-bold text-foreground">
              معاينة قوالب حماية الأجور (مدد WPS) للبنوك السعودية السبعة
            </h3>
          </div>
          {onOpenWpsModal && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenWpsModal}
              className="h-7 text-xs gap-1.5"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-primary" />
              توليد دفعة WPS
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {bankTemplates.map((bank) => {
            const isSelected = bank.key === selectedBankKey;
            return (
              <button
                key={bank.key}
                type="button"
                aria-pressed={isSelected}
                data-testid={`saudi-wps-bank-${bank.key}`}
                onClick={() => setSelectedBankKey(bank.key)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground font-bold shadow-xs"
                    : "border-border bg-card text-foreground hover:bg-muted/70"
                }`}
              >
                <span>{bank.nameAr}</span>
                <span
                  className={`font-mono text-[10px] ${
                    isSelected
                      ? "text-primary-foreground/90"
                      : "text-muted-foreground"
                  }`}
                >
                  {bank.bankCode}
                </span>
              </button>
            );
          })}
        </div>

        {/* Selected Bank Compact Preview Strip */}
        <div className="rounded-lg border bg-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-foreground">
              {activeBankTemplate.nameAr}
            </span>
            <Badge variant="outline" className="font-mono text-[10px]">
              SARIE {activeBankTemplate.sarieCode}
            </Badge>
            <Badge variant="outline" className="font-mono text-[10px]">
              SWIFT: {activeBankTemplate.swiftBic}
            </Badge>
            <Badge variant="secondary" className="font-mono text-[10px] uppercase">
              .{activeBankTemplate.fileExtension} ({activeBankTemplate.encoding})
            </Badge>
            <span className="text-muted-foreground">
              حد الدفعة:{" "}
              <strong className="font-mono text-foreground">
                {activeBankTemplate.maxBatchRecords.toLocaleString("en-US")}
              </strong>{" "}
              سجل
            </span>
          </div>
          <div className="font-mono text-[10px] text-primary bg-primary/5 border border-primary/20 rounded-md px-2 py-0.5">
            {sampleWpsFileName}
          </div>
        </div>
      </div>
    </section>
  );
}
