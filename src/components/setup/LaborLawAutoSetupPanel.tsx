import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Scale,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import type { CountryCode } from "../../lib/domains/country-packs";
import type { BasicDataSetupState } from "../../lib/domains/setup/basic-data-setup-store";
import {
  COUNTRY_LABOR_LAW_BLUEPRINTS,
  LABOR_LAW_PILLARS,
  auditSystemAgainstLaborLaw,
  buildLaborLawCompliantSetupState,
  type LaborLawPillarId,
} from "../../lib/domains/setup/labor-law-auto-setup";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

const COUNTRY_ORDER: readonly CountryCode[] = ["SA", "EG", "AE", "QA", "OM", "BH", "KW"];

interface LaborLawAutoSetupPanelProps {
  state: BasicDataSetupState;
  updateState: (updater: (prev: BasicDataSetupState) => BasicDataSetupState) => void;
  canManage: boolean;
  onJumpToRegulation?: (screenId: string) => void;
}

export const LaborLawAutoSetupPanel: React.FC<LaborLawAutoSetupPanelProps> = ({
  state,
  updateState,
  canManage,
  onJumpToRegulation,
}) => {
  const { company, leaveTypes, shifts, updateCompany, addLeaveType, addShift, refreshCoreData } =
    useApp();

  const initialCountry = (
    COUNTRY_ORDER.includes(state.general.defaultCountryCode as CountryCode)
      ? state.general.defaultCountryCode
      : "SA"
  ) as CountryCode;

  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(initialCountry);
  const [selectedPillars, setSelectedPillars] = useState<LaborLawPillarId[]>(() =>
    LABOR_LAW_PILLARS.map((p) => p.id),
  );
  const [isApplying, setIsApplying] = useState(false);
  const [executionLog, setExecutionLog] = useState<string[]>([]);

  const blueprint = COUNTRY_LABOR_LAW_BLUEPRINTS[selectedCountry];

  const audit = useMemo(
    () =>
      auditSystemAgainstLaborLaw({
        countryCode: selectedCountry,
        company,
        leaveTypes,
        shifts,
        basicDataSetupState: state,
      }),
    [selectedCountry, company, leaveTypes, shifts, state],
  );

  const togglePillar = (id: LaborLawPillarId) => {
    setSelectedPillars((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleApplyFullAutoSetup = async () => {
    if (!canManage || selectedPillars.length === 0 || isApplying) return;
    setIsApplying(true);
    const logs: string[] = [];

    try {
      // 1. Update BasicDataSetupState atomically (zero duplication — merges in place)
      updateState((prev) =>
        buildLaborLawCompliantSetupState(prev, selectedCountry, selectedPillars),
      );
      logs.push(
        `تم ضبط لوائح التهيئة (${selectedPillars.length} محاور) وفق ${blueprint.lawTitleAr} دون أي تكرار.`,
      );

      // 2. Sync company locale in live DB if selected
      if (selectedPillars.includes("company_locale") && company?.id) {
        const companyOk = await updateCompany({
          ...company,
          country: blueprint.countryNameAr,
          currency: blueprint.currency,
          timezone: blueprint.timezone,
        });
        if (companyOk) {
          logs.push(
            `تم تحديث ملف المنشأة (${blueprint.countryNameAr} · ${blueprint.currency} · ${blueprint.timezone}).`,
          );
        }
      }

      // 3. Add ONLY missing statutory leave types (strictly deduped)
      if (selectedPillars.includes("statutory_leaves") && audit.missingLeaveTypes.length > 0) {
        let addedLeaves = 0;
        for (const preset of audit.missingLeaveTypes) {
          const ok = await addLeaveType({
            ...preset,
            companyId: company?.id || undefined,
          });
          if (ok) addedLeaves += 1;
        }
        logs.push(
          `تمت إضافة ${addedLeaves} نوع إجازة نظامية ناقصة فقط (مع الحفاظ على الموجودة ومنع أي تكرار).`,
        );
      } else if (selectedPillars.includes("statutory_leaves")) {
        logs.push("جميع الإجازات النظامية موجودة مسبقاً — لم يُضف أي سجل مكرر.");
      }

      // 4. Add official default shift ONLY if company has 0 shifts
      if (selectedPillars.includes("working_hours_shifts") && audit.needsDefaultShift) {
        const shiftOk = await addShift({
          ...blueprint.defaultShift,
          companyId: company?.id || undefined,
        });
        if (shiftOk) {
          logs.push(`تم إنشاء وردية الدوام النظامي (${blueprint.defaultShift.nameAr}).`);
        }
      } else if (selectedPillars.includes("working_hours_shifts")) {
        logs.push(`الورديات الحالية (${shifts.length}) محفوظة دون تكرار وتم ضبط ساعات العمل اليومية.`);
      }

      await refreshCoreData();
      setExecutionLog(logs);
      toast.success(
        `تمت تهيئة النظام بالكامل وفق ${blueprint.authorityAr} بنجاح (صفر تكرار)`,
      );
    } catch (err: any) {
      toast.error(err?.message || "حدث خطأ أثناء التهيئة التلقائية بقانون العمل");
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div data-testid="labor-law-auto-setup-panel" dir="rtl" className="space-y-5">
      {/* Hero Banner with Live Compliance Score & 1-Click Execute */}
      <div className="rounded-3xl border border-primary/30 bg-gradient-to-l from-primary/[0.07] via-card to-card p-5 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="h-10 w-10 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Scale className="h-5 w-5" />
              </span>
              <h2 className="text-base sm:text-lg font-black text-foreground">
                التهيئة التلقائية الشاملة وفق قانون العمل ({blueprint.flag} {blueprint.countryNameAr})
              </h2>
              <Badge
                variant="outline"
                data-testid="labor-law-compliance-score-badge"
                className={`rounded-full text-xs font-mono font-bold ${
                  audit.scorePercent === 100
                    ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                    : "bg-amber-500/10 text-amber-800 border-amber-500/30"
                }`}
              >
                الامتثال الحالي: {audit.scorePercent}% ({audit.compliantCount} / {audit.totalPillars})
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              <strong>الجهة التشريعية:</strong> {blueprint.authorityAr} — ضغطة واحدة تهيّئ كافة محاور النظام تلقائياً (ساعات العمل، الإجازات النظامية، تدرّج التأمينات، سقف الاستقطاع، فترة التجربة، WPS، السلف، والربط المحاسبي) <strong>مع ضمان صفر ازدواجية أو تكرار للبيانات القائمة</strong>.
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="labor-law-apply-all-btn"
            disabled={!canManage || isApplying || selectedPillars.length === 0}
            onClick={handleApplyFullAutoSetup}
            className="rounded-full text-xs font-black h-11 px-6 gap-2 shadow-sm cursor-pointer shrink-0"
          >
            {isApplying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Wand2 className="h-4 w-4" />
            )}
            تهيئة النظام بالكامل وفق قانون العمل الآن ({selectedPillars.length})
          </Button>
        </div>

        {/* 7-Country Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 me-1">
            <Globe className="h-3.5 w-3.5" />
            اختر قانون العمل للدولة:
          </span>
          {COUNTRY_ORDER.map((code) => {
            const bp = COUNTRY_LABOR_LAW_BLUEPRINTS[code];
            const isSelected = selectedCountry === code;
            return (
              <button
                key={code}
                type="button"
                data-testid={`labor-law-country-${code}`}
                onClick={() => {
                  setSelectedCountry(code);
                  setExecutionLog([]);
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                  isSelected
                    ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                    : "bg-card text-foreground/80 border-border/80 hover:border-primary/40"
                }`}
              >
                <span>{bp.flag}</span>
                <span>{bp.countryNameAr}</span>
              </button>
            );
          })}
        </div>

        {/* Statutory Snapshot Strip for Selected Country */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-2xl border border-border/70 bg-background/80 p-3">
            <div className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3 text-primary" />
              ساعات العمل والإضافي
            </div>
            <div className="text-xs font-black text-foreground mt-1">
              {blueprint.standardDailyHours}س/يوم · {blueprint.standardWeeklyHours}س/أسبوع (إضافي {blueprint.overtimeMultiplierPct}%)
            </div>
          </div>
          <div className="rounded-2xl border border-border/70 bg-background/80 p-3">
            <div className="text-[10px] font-bold text-muted-foreground">فترة التجربة والإشعار</div>
            <div className="text-xs font-black text-foreground mt-1">
              حتى {blueprint.maxProbationDays} يوماً · إشعار {blueprint.noticeDaysEmployee}/{blueprint.noticeDaysEmployer} يوماً
            </div>
          </div>
          <div className="rounded-2xl border border-border/70 bg-background/80 p-3">
            <div className="text-[10px] font-bold text-muted-foreground">سقف الاستقطاع الشهري</div>
            <div className="text-xs font-black text-foreground mt-1">
              {blueprint.maxDeductionCapPct}% كحد أقصى (محمي برمجياً)
            </div>
          </div>
          <div className="rounded-2xl border border-border/70 bg-background/80 p-3">
            <div className="text-[10px] font-bold text-muted-foreground">الإجازات النظامية</div>
            <div className="text-xs font-black text-foreground mt-1">
              {blueprint.statutoryLeaves.length} أنواع نظامية ({audit.missingLeaveTypes.length === 0 ? "مكتملة" : `ينقص ${audit.missingLeaveTypes.length}`})
            </div>
          </div>
        </div>
      </div>

      {/* 8 Statutory Pillars Checklist */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {LABOR_LAW_PILLARS.map((pillar) => {
          const status = audit.pillars[pillar.id];
          const isChecked = selectedPillars.includes(pillar.id);

          return (
            <div
              key={pillar.id}
              data-testid={`labor-law-pillar-${pillar.id}`}
              className={`rounded-2xl border p-4 transition-all space-y-2 ${
                status.compliant
                  ? "border-emerald-500/30 bg-emerald-500/[0.03]"
                  : isChecked
                    ? "border-primary/35 bg-card"
                    : "border-border/70 bg-muted/20 opacity-80"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => togglePillar(pillar.id)}
                    className="mt-1 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-foreground">{pillar.titleAr}</span>
                      <Badge variant="outline" className="text-[10px] rounded-full">
                        {pillar.articleRefAr}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                      {pillar.summaryAr}
                    </p>
                  </div>
                </label>

                <Badge
                  variant="outline"
                  className={`rounded-full text-[10px] font-bold shrink-0 ${
                    status.compliant
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-800 border-amber-500/30"
                  }`}
                >
                  {status.compliant ? "مطابق" : "سيتم ضبطه"}
                </Badge>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50 text-[11px]">
                <span className="text-muted-foreground truncate">{status.detailAr}</span>
                {onJumpToRegulation && pillar.targetScreenId !== "basic_data_general" && (
                  <button
                    type="button"
                    onClick={() => onJumpToRegulation(pillar.targetScreenId)}
                    className="text-primary font-bold hover:underline shrink-0 cursor-pointer"
                  >
                    مراجعة اللائحة ←
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Statutory EOSB & Social Insurance Reference Footnote */}
      <div className="rounded-2xl border border-border/80 bg-muted/25 p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <div>
            <div className="font-black text-foreground">قاعدة التأمينات الاجتماعية المطبّقة:</div>
            <p className="text-muted-foreground mt-0.5">{blueprint.socialInsuranceSummaryAr}</p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Sparkles className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-black text-foreground">قاعدة مكافأة نهاية الخدمة المطبّقة:</div>
            <p className="text-muted-foreground mt-0.5">{blueprint.eosbSummaryAr}</p>
          </div>
        </div>
      </div>

      {/* Execution Result Log */}
      {executionLog.length > 0 && (
        <div
          data-testid="labor-law-execution-log"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-1.5"
        >
          <div className="flex items-center gap-2 text-xs font-black text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            ملخص التهيئة التلقائية المنفّذة:
          </div>
          <ul className="space-y-1 text-xs text-emerald-900 dark:text-emerald-200 list-disc list-inside">
            {executionLog.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
