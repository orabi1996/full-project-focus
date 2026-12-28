import React, { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowUpLeft,
  Building2,
  FileWarning,
  Landmark,
  Scale,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import type { CountryCode } from "../../lib/domains/country-packs";
import { getCompanyToday } from "../../lib/domains/dashboard";
import {
  useBasicDataSetup,
  type CompanyBranchDocumentRecord,
} from "../../lib/domains/setup/basic-data-setup-store";
import {
  COUNTRY_LABOR_LAW_BLUEPRINTS,
  auditSystemAgainstLaborLaw,
} from "../../lib/domains/setup/labor-law-auto-setup";
import {
  computeMultiBranchExecutiveAnalytics,
  type NitaqatBand,
} from "../../lib/domains/organization/branch-analytics-engine";
import { evaluatePayrollGosiSummary } from "../../lib/domains/payroll/regulations-payroll-bridge";
import { Badge } from "../ui/badge";

const EXECUTIVE_ALLOWED_ROLES = new Set<string>([
  "super_admin",
  "hr_manager",
  "org_admin",
  "finance_officer",
  "payroll_officer",
]);

const VALID_COUNTRY_CODES: readonly CountryCode[] = [
  "SA",
  "EG",
  "AE",
  "QA",
  "OM",
  "BH",
  "KW",
];

const NITAQAT_BAND_META: Record<NitaqatBand, { label: string; badgeClass: string }> = {
  platinum: {
    label: "بلاتيني",
    badgeClass:
      "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  },
  high_green: {
    label: "أخضر مرتفع",
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  mid_green: {
    label: "أخضر متوسط",
    badgeClass:
      "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  },
  low_green: {
    label: "أخضر منخفض",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  red: {
    label: "أحمر",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  },
};

function resolveOverallNitaqatBand(saudizationPct: number): NitaqatBand {
  if (saudizationPct >= 50) return "platinum";
  if (saudizationPct >= 35) return "high_green";
  if (saudizationPct >= 25) return "mid_green";
  if (saudizationPct >= 15) return "low_green";
  return "red";
}

function countExpiringBranchDocumentsWithinDays(
  branchDocuments: readonly CompanyBranchDocumentRecord[] | undefined,
  referenceDateIso: string,
  maxDays: number,
): { total: number; expired: number } {
  if (!Array.isArray(branchDocuments) || branchDocuments.length === 0) {
    return { total: 0, expired: 0 };
  }

  const refTime = new Date(`${referenceDateIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(refTime)) {
    return { total: 0, expired: 0 };
  }

  let total = 0;
  let expired = 0;
  for (const doc of branchDocuments) {
    if (!doc?.expiryDate || !/^\d{4}-\d{2}-\d{2}/.test(doc.expiryDate)) continue;
    const targetTime = new Date(`${doc.expiryDate.slice(0, 10)}T00:00:00Z`).getTime();
    if (Number.isNaN(targetTime)) continue;
    const diffDays = Math.floor((targetTime - refTime) / 86_400_000);
    if (diffDays <= maxDays) {
      total += 1;
      if (diffDays < 0) expired += 1;
    }
  }

  return { total, expired };
}

function formatWholeCurrency(amount: number, currency: string): string {
  return `${Math.round(amount).toLocaleString("en-US")} ${currency}`;
}

export const ExecutiveComplianceOverviewCard: React.FC = () => {
  const navigate = useNavigate();
  const {
    company,
    currentRole,
    employees,
    workLocations,
    loans,
    leaveTypes,
    shifts,
  } = useApp();

  const { state: basicDataSetupState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  const todayIso = useMemo(
    () => getCompanyToday(company?.timezone || "Asia/Riyadh"),
    [company?.timezone],
  );

  const countryCode: CountryCode = VALID_COUNTRY_CODES.includes(
    basicDataSetupState.general.defaultCountryCode as CountryCode,
  )
    ? (basicDataSetupState.general.defaultCountryCode as CountryCode)
    : "SA";

  const blueprint = COUNTRY_LABOR_LAW_BLUEPRINTS[countryCode];

  const laborLawAudit = useMemo(
    () =>
      auditSystemAgainstLaborLaw({
        countryCode,
        company,
        leaveTypes,
        shifts,
        basicDataSetupState,
      }),
    [countryCode, company, leaveTypes, shifts, basicDataSetupState],
  );

  const branchAnalytics = useMemo(
    () =>
      computeMultiBranchExecutiveAnalytics({
        workLocations,
        employees,
        loans,
        basicDataSetupState,
        referenceDateIso: todayIso,
      }),
    [workLocations, employees, loans, basicDataSetupState, todayIso],
  );

  const gosiSummary = useMemo(
    () =>
      evaluatePayrollGosiSummary(
        employees,
        basicDataSetupState.gosiSchedule,
        todayIso,
      ),
    [employees, basicDataSetupState.gosiSchedule, todayIso],
  );

  const branchDocs90Days = useMemo(
    () =>
      countExpiringBranchDocumentsWithinDays(
        basicDataSetupState.branchDocuments,
        todayIso,
        90,
      ),
    [basicDataSetupState.branchDocuments, todayIso],
  );

  const canViewExecutiveOverview =
    EXECUTIVE_ALLOWED_ROLES.has(String(currentRole)) ||
    canManageModule(currentRole, "setup") ||
    canManageModule(currentRole, "country_packs");

  if (!canViewExecutiveOverview) {
    return null;
  }

  const currency =
    company?.currency || basicDataSetupState.general.defaultCurrency || "SAR";
  const overallNitaqatBand = resolveOverallNitaqatBand(
    branchAnalytics.overallSaudizationPct,
  );
  const nitaqatMeta = NITAQAT_BAND_META[overallNitaqatBand];

  const employeeDocs90Days = branchAnalytics.totalExpiringDocs90Days;
  const totalDocsRadar90Days = employeeDocs90Days + branchDocs90Days.total;

  const complianceTone =
    laborLawAudit.scorePercent >= 90
      ? {
          badge:
            "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          value: "text-emerald-700 dark:text-emerald-400",
          bar: "bg-emerald-500",
          label: "ممتثل",
        }
      : laborLawAudit.scorePercent >= 65
        ? {
            badge:
              "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            value: "text-amber-700 dark:text-amber-400",
            bar: "bg-amber-500",
            label: "متقدم",
          }
        : {
            badge:
              "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
            value: "text-rose-700 dark:text-rose-400",
            bar: "bg-rose-500",
            label: "يحتاج استكمال",
          };

  const docsRadarTone =
    totalDocsRadar90Days === 0
      ? {
          border: "border-border/70 bg-muted/20 hover:border-emerald-400/60",
          icon: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
          value: "text-emerald-700 dark:text-emerald-400",
          badge:
            "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          label: "سليم ✓",
        }
      : branchDocs90Days.expired > 0 || totalDocsRadar90Days >= 5
        ? {
            border: "border-rose-300/80 dark:border-rose-800/70 bg-card hover:border-rose-400",
            icon: "bg-rose-500/12 text-rose-600 dark:text-rose-400",
            value: "text-rose-700 dark:text-rose-400",
            badge:
              "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
            label: branchDocs90Days.expired > 0 ? "متابعة عاجلة" : "أولوية عالية",
          }
        : {
            border: "border-amber-300/70 dark:border-amber-800/60 bg-card hover:border-amber-400",
            icon: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
            value: "text-amber-700 dark:text-amber-400",
            badge:
              "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
            label: "قريبة الانتهاء",
          };

  return (
    <section
      data-testid="executive-compliance-overview-card"
      dir="rtl"
      aria-labelledby="executive-compliance-overview-heading"
      className="rounded-3xl border border-primary/20 bg-card p-4 sm:p-5 shadow-2xs space-y-4"
    >
      {/* Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="executive-compliance-overview-heading"
                className="text-sm sm:text-base font-black text-foreground truncate"
              >
                لوحة الامتثال التنفيذي — {company?.legalNameAr || "المنشأة"}
              </h2>
              <Badge
                variant="outline"
                className="h-5 rounded-full border-primary/25 bg-primary/8 px-2 text-[10px] font-bold text-primary"
              >
                {blueprint.flag} {blueprint.countryNameAr}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              ملخص مباشر للإدارة العليا يربط قانون العمل والفروع ونطاقات وكتلة الرواتب وتدرّج GOSI (2024–2028) ورادار الوثائق
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge
            variant="outline"
            className={`h-6 rounded-full px-2.5 text-[11px] font-bold tabular-nums ${complianceTone.badge}`}
          >
            امتثال النظام: {laborLawAudit.scorePercent}%
          </Badge>
          <span className="hidden sm:inline-block rounded-full border border-border/70 bg-muted/50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
            {todayIso}
          </span>
        </div>
      </div>

      {/* 5 Balanced Executive Indicators */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {/* 1. Labor Law Compliance */}
        <div
          data-testid="exec-overview-labor-law"
          className="flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-3.5 transition-colors hover:border-primary/40"
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Scale className="h-4 w-4" aria-hidden="true" />
              </div>
              <Badge
                variant="outline"
                className={`h-5 rounded-full px-2 text-[10px] font-bold ${complianceTone.badge}`}
              >
                {complianceTone.label}
              </Badge>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">
                الامتثال لقانون العمل
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-black leading-none tabular-nums ${complianceTone.value}`}
                >
                  {laborLawAudit.scorePercent}%
                </span>
                <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                  ({laborLawAudit.compliantCount}/{laborLawAudit.totalPillars} محاور)
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full transition-all ${complianceTone.bar}`}
                  style={{ width: `${Math.min(100, Math.max(0, laborLawAudit.scorePercent))}%` }}
                />
              </div>
              <p className="mt-1.5 truncate text-[10px] text-muted-foreground">
                {laborLawAudit.missingLeaveTypes.length > 0
                  ? `ينقص ${laborLawAudit.missingLeaveTypes.length} إجازة نظامية`
                  : `مهيّأ وفق لوائح ${blueprint.countryNameAr}`}
              </p>
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              data-testid="exec-overview-btn-labor-law"
              onClick={() =>
                void navigate({
                  to: "/regulations-setup" as never,
                  search: { screen: "labor_law_auto_setup" } as never,
                })
              }
              className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 cursor-pointer"
            >
              <span className="truncate">التهيئة بقانون العمل</span>
              <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 2. Branches & Saudization (Nitaqat) */}
        <div
          data-testid="exec-overview-branches"
          className="flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-3.5 transition-colors hover:border-emerald-500/40"
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Building2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <Badge
                variant="outline"
                className={`h-5 rounded-full px-2 text-[10px] font-bold ${nitaqatMeta.badgeClass}`}
              >
                نطاقات: {nitaqatMeta.label}
              </Badge>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">
                الفروع والسعودة (نطاقات)
              </p>
              <div className="mt-1 flex items-baseline gap-2 flex-wrap">
                <span className="text-2xl font-black leading-none tabular-nums text-emerald-700 dark:text-emerald-400">
                  {branchAnalytics.overallSaudizationPct.toFixed(1)}%
                </span>
                <span className="rounded-full bg-background/80 border border-border/60 px-1.5 py-0.5 text-[10px] font-bold text-foreground tabular-nums">
                  {workLocations.length} فرعاً
                </span>
              </div>
              <p className="mt-2 truncate text-[10px] text-muted-foreground tabular-nums">
                {branchAnalytics.activeBranchesWithStaff} فرع نشط · {branchAnalytics.totalSaudi} مواطن / {branchAnalytics.totalEmployees} موظف
              </p>
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              data-testid="exec-overview-btn-branches"
              onClick={() =>
                void navigate({
                  to: "/reports" as never,
                  search: { tab: "branches" } as never,
                })
              }
              className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/5 cursor-pointer"
            >
              <span className="truncate">تحليلات الفروع</span>
              <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 3. Monthly Payroll Mass */}
        <div
          data-testid="exec-overview-payroll"
          className="flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-3.5 transition-colors hover:border-purple-500/40"
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </div>
              <Badge
                variant="outline"
                className="h-5 rounded-full border-purple-500/30 bg-purple-500/10 px-2 text-[10px] font-bold text-purple-700 dark:text-purple-300 tabular-nums"
              >
                {branchAnalytics.totalEmployees} موظف
              </Badge>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">
                كتلة الرواتب الشهرية
              </p>
              <div className="mt-1 flex items-baseline gap-1 min-w-0">
                <span
                  className="truncate text-lg xl:text-xl font-black leading-tight tabular-nums text-foreground"
                  title={formatWholeCurrency(branchAnalytics.totalMonthlyGross, currency)}
                >
                  {Math.round(branchAnalytics.totalMonthlyGross).toLocaleString("en-US")}
                </span>
                <span className="shrink-0 text-[11px] font-bold text-muted-foreground">
                  {currency}
                </span>
              </div>
              <p className="mt-2 truncate text-[10px] text-muted-foreground">
                إجمالي الأجور الأساسية والبدلات الشهرية
              </p>
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              data-testid="exec-overview-btn-payroll"
              onClick={() => void navigate({ to: "/payroll" })}
              className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground transition-colors hover:border-purple-500/40 hover:bg-purple-500/5 cursor-pointer"
            >
              <span className="truncate">مسيرات الرواتب</span>
              <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 4. GOSI (2024–2028) */}
        <div
          data-testid="exec-overview-gosi"
          className="flex flex-col justify-between rounded-2xl border border-border/80 bg-muted/20 p-3.5 transition-colors hover:border-indigo-500/40"
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Landmark className="h-4 w-4" aria-hidden="true" />
              </div>
              <Badge
                variant="outline"
                className="h-5 rounded-full border-indigo-500/30 bg-indigo-500/10 px-2 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 tabular-nums"
              >
                تدرّج جديد: {gosiSummary.newSaudiCount}
              </Badge>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">
                تأمينات GOSI (2024–2028)
              </p>
              <div className="mt-1 flex items-baseline gap-1 min-w-0">
                <span
                  className="truncate text-lg xl:text-xl font-black leading-tight tabular-nums text-foreground"
                  title={formatWholeCurrency(gosiSummary.totalCombinedGosi, currency)}
                >
                  {Math.round(gosiSummary.totalCombinedGosi).toLocaleString("en-US")}
                </span>
                <span className="shrink-0 text-[11px] font-bold text-muted-foreground">
                  {currency}
                </span>
              </div>
              <p className="mt-2 truncate text-[10px] text-muted-foreground tabular-nums">
                منشأة: {Math.round(gosiSummary.totalEmployerGosi).toLocaleString("en-US")} · موظف: {Math.round(gosiSummary.totalEmployeeGosi).toLocaleString("en-US")}
              </p>
              <p className="mt-0.5 truncate text-[10px] font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                شريحة التدرّج: {gosiSummary.newSaudiCount} مشترك ({gosiSummary.activeNewTierEmployeeRate}% / {gosiSummary.activeNewTierEmployerRate}%)
              </p>
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              data-testid="exec-overview-btn-gosi"
              onClick={() =>
                void navigate({
                  to: "/regulations-setup" as never,
                  search: { screen: "deductions_regulation" } as never,
                })
              }
              className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground transition-colors hover:border-indigo-500/40 hover:bg-indigo-500/5 cursor-pointer"
            >
              <span className="truncate">جدول تدرّج GOSI</span>
              <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 5. Document Radar (90 Days) */}
        <div
          data-testid="exec-overview-docs-radar"
          className={`flex flex-col justify-between rounded-2xl border p-3.5 transition-colors ${docsRadarTone.border}`}
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${docsRadarTone.icon}`}
              >
                <FileWarning className="h-4 w-4" aria-hidden="true" />
              </div>
              <Badge
                variant="outline"
                className={`h-5 rounded-full px-2 text-[10px] font-bold ${docsRadarTone.badge}`}
              >
                {docsRadarTone.label}
              </Badge>
            </div>

            <div>
              <p className="text-xs font-bold text-foreground">
                رادار الوثائق (90 يوماً)
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span
                  className={`text-2xl font-black leading-none tabular-nums ${docsRadarTone.value}`}
                >
                  {totalDocsRadar90Days}
                </span>
                <span className="text-[10px] font-semibold text-muted-foreground">
                  وثيقة وترخيص
                </span>
              </div>
              <p className="mt-2 truncate text-[10px] text-muted-foreground tabular-nums">
                موظفون: {employeeDocs90Days} · فروع وتراخيص: {branchDocs90Days.total}
              </p>
            </div>
          </div>

          <div className="mt-3 pt-1">
            <button
              type="button"
              data-testid="exec-overview-btn-docs-radar"
              onClick={() =>
                void navigate({
                  to: "/documents" as never,
                  search: { tab: "radar" } as never,
                })
              }
              className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-card px-2.5 py-1.5 text-[11px] font-bold text-foreground transition-colors hover:border-rose-500/40 hover:bg-rose-500/5 cursor-pointer"
            >
              <span className="truncate">رادار الوثائق</span>
              <ArrowUpLeft className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ExecutiveComplianceOverviewCard;
