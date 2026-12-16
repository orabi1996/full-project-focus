import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Globe2,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  AlertTriangle,
  Building2,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  DEFAULT_ACTIVE_PLAN_TIER,
  IMMUTABLE_COMPLIANCE_INVARIANTS,
  SAAS_PLAN_CATALOG,
  SAAS_PLAN_ORDER,
  calculateSubscriptionQuote,
  countEnabledModulesForPlan,
  evaluateSeatUsage,
  getPlanFeatureFlags,
  type BillingCycle,
  type SaasPlanTier,
} from "../../lib/domains/billing/plan-feature-flags";
import { toast } from "sonner";

const SEAT_STATUS_META = {
  ok: {
    labelAr: "ضمن الحد المتعاقد عليه",
    badgeClass: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30",
    barClass: "bg-emerald-500",
  },
  soft_overage: {
    labelAr: "نافذة التجاوز المرن (+10% True-Up)",
    badgeClass: "bg-amber-500/10 text-amber-700 border-amber-500/30",
    barClass: "bg-amber-500",
  },
  hard_limit: {
    labelAr: "تجاوز الحد الأقصى — يتطلب ترقية مقاعد",
    badgeClass: "bg-rose-500/10 text-rose-700 border-rose-500/30",
    barClass: "bg-rose-600",
  },
} as const;

export const SubscriptionPlanPanel: React.FC = () => {
  const { employees, company, currentRole } = useApp();
  const canManageSubscription = canManageModule(currentRole, "setup");

  // Defaults safely to sovereign_ai in Demo/Pilot so zero operational screens are ever blocked
  const [previewTier, setPreviewTier] = useState<SaasPlanTier>(DEFAULT_ACTIVE_PLAN_TIER);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("annual");
  const [isPilotPromo, setIsPilotPromo] = useState<boolean>(true);
  const [isKsaCustomer, setIsKsaCustomer] = useState<boolean>(() => {
    const country = (company?.country || "").toLowerCase();
    if (!country) return true;
    return country.includes("السعود") || country.includes("saudi") || country === "sa";
  });

  const activePlan = SAAS_PLAN_CATALOG[previewTier];
  const activeFlags = getPlanFeatureFlags(previewTier);

  const liveEmployeesCount = employees.length;
  const contractedSeats = Math.max(activePlan.minContractedSeats, liveEmployeesCount || 25);

  const seatUsage = useMemo(
    () => evaluateSeatUsage(liveEmployeesCount, contractedSeats, activeFlags.softOveragePct),
    [liveEmployeesCount, contractedSeats, activeFlags.softOveragePct],
  );

  const quote = useMemo(
    () =>
      calculateSubscriptionQuote({
        tier: previewTier,
        employeesCount: Math.max(liveEmployeesCount, activePlan.minContractedSeats),
        billingCycle,
        isPilotPromo,
        isKsaCustomer,
      }),
    [previewTier, liveEmployeesCount, activePlan.minContractedSeats, billingCycle, isPilotPromo, isKsaCustomer],
  );

  const seatStatusMeta = SEAT_STATUS_META[seatUsage.status];
  const progressBarPct = Math.min(100, Math.max(0, seatUsage.utilizationPct));

  const handleSelectPreviewTier = (tier: SaasPlanTier) => {
    if (!canManageSubscription) {
      toast.error("تغيير معاينة الباقة متاح لمدير النظام ومدير الموارد البشرية فقط.");
      return;
    }
    setPreviewTier(tier);
    toast.success(`تمت معاينة باقة ${SAAS_PLAN_CATALOG[tier].nameAr} محلياً دون تعطيل أي شاشة تشغيلية.`);
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* 1. Active Subscription & ZATCA Phase 2 Readiness Banner */}
      <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-12 w-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <CreditCard className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base md:text-lg font-black text-foreground">
                  الباقة والاشتراك المؤسسي — {activePlan.nameAr}
                </h2>
                <Badge className="rounded-full text-[10px] font-bold bg-primary text-primary-foreground">
                  {activePlan.nameEn}
                </Badge>
                <Badge
                  variant="outline"
                  className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-500/30 gap-1"
                >
                  <Receipt className="h-3 w-3" />
                  جاهز للفوترة الإلكترونية ZATCA Phase 2 (UBL 2.1 + Clearance)
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                {activePlan.taglineAr} — وضع المعاينة المحلية لا يعطّل أي شاشة تشغيلية في بيئة التشغيل التجريبي.
              </p>
            </div>
          </div>

          {/* Billing Cycle & Promo Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-border/80 bg-muted/40 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setBillingCycle("annual")}
                className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                  billingCycle === "annual"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                سنوي (خصم 20%)
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle("monthly")}
                className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                  billingCycle === "monthly"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                شهري
              </button>
            </div>

            <Button
              type="button"
              size="sm"
              variant={isPilotPromo ? "default" : "outline"}
              onClick={() => setIsPilotPromo((prev) => !prev)}
              className="rounded-full text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              خصم الروّاد 35% (السنة الأولى)
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setIsKsaCustomer((prev) => !prev)}
              className="rounded-full text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
            >
              <Globe2 className="h-3.5 w-3.5 text-primary" />
              {isKsaCustomer ? "عميل سعودي (15% VAT)" : "تصدير خليجي (0% VATEX-SA-32)"}
            </Button>
          </div>
        </div>

        {/* Live Seat Usage Meter */}
        <div className="rounded-2xl border border-border/70 bg-muted/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-foreground">
              <Users className="h-4 w-4 text-primary" />
              <span>مقياس المقاعد النشطة (Live Seat Meter)</span>
              <Badge variant="outline" className={`rounded-full text-[10px] font-bold ${seatStatusMeta.badgeClass}`}>
                {seatStatusMeta.labelAr}
              </Badge>
            </div>
            <div className="font-mono text-xs font-black text-foreground">
              {seatUsage.activeEmployees} / {seatUsage.contractedSeats} مقعد ({seatUsage.utilizationPct}%)
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${seatStatusMeta.barClass}`}
              style={{ width: `${progressBarPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              سقف التجاوز المرن (+{seatUsage.softOveragePct}%):{" "}
              <strong className="font-mono text-foreground">{seatUsage.softLimitSeats} مقعد</strong> — لا يُمنع إنشاء موظف داخل النافذة المرنة لحماية استمرارية الرواتب.
            </span>
            <span className="font-mono">
              الدول المسموحة: {activeFlags.maxCountries} • SLA {activeFlags.sla.uptimePct}%
            </span>
          </div>
        </div>

        {/* Immutable PDPL/SDAIA Governance Invariants */}
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" />
            ثوابت الامتثال الإلزامية في جميع الباقات (غير قابلة للتعطيل):
          </span>
          <div className="flex flex-wrap items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
            <Badge variant="outline" className="rounded-full text-[10px] border-emerald-500/30 bg-card">
              Zero-PII AI Proxy: {IMMUTABLE_COMPLIANCE_INVARIANTS.aiZeroPiiProxyEnforced ? "مفروض" : "معطّل"}
            </Badge>
            <Badge variant="outline" className="rounded-full text-[10px] border-emerald-500/30 bg-card">
              موافقة بشرية HITL: {IMMUTABLE_COMPLIANCE_INVARIANTS.aiHitlApprovalRequired ? "إلزامية" : "اختيارية"}
            </Badge>
            <Badge variant="outline" className="rounded-full text-[10px] border-emerald-500/30 bg-card">
              حجب المجموعات الصغرى: N ≥ {IMMUTABLE_COMPLIANCE_INVARIANTS.engagementMinGroupSuppression}
            </Badge>
          </div>
        </div>
      </div>

      {/* 2. 3-Tier SaaS Plan Comparison & Interactive Preview Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {SAAS_PLAN_ORDER.map((tier) => {
          const plan = SAAS_PLAN_CATALOG[tier];
          const isSelected = previewTier === tier;
          const unitPrice = billingCycle === "annual" ? plan.annualPepmSar : plan.monthlyPepmSar;
          const enabledModulesCount = countEnabledModulesForPlan(tier);

          return (
            <div
              key={tier}
              className={`rounded-3xl border p-5 bg-card shadow-xs flex flex-col justify-between transition-all ${
                isSelected
                  ? "border-primary ring-2 ring-primary/20 shadow-md"
                  : "border-border/80 hover:border-primary/40"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-foreground">{plan.nameAr}</h3>
                    <p className="text-[11px] font-mono text-muted-foreground">{plan.nameEn}</p>
                  </div>
                  {isSelected && (
                    <Badge className="rounded-full text-[10px] font-bold bg-primary text-primary-foreground">
                      الباقة المعروضة
                    </Badge>
                  )}
                </div>

                <div className="rounded-2xl bg-muted/40 p-3.5 border border-border/60">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-primary">{unitPrice}</span>
                    <span className="text-xs font-bold text-foreground">ر.س / موظف / شهر</span>
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-1 flex flex-wrap gap-x-2">
                    <span>الحد الأدنى: {plan.minContractedSeats} مقعد</span>
                    <span>•</span>
                    <span>النطاق: {plan.recommendedSizeAr}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl bg-muted/30 p-2 border border-border/50">
                    <span className="text-muted-foreground block text-[10px]">الدول المدعومة</span>
                    <span className="font-black text-foreground font-mono">
                      {plan.maxCountries === 7 ? "جميع الدول الـ 7" : `حتى ${plan.maxCountries} ${plan.maxCountries === 1 ? "دولة" : "دول"}`}
                    </span>
                  </div>
                  <div className="rounded-xl bg-muted/30 p-2 border border-border/50">
                    <span className="text-muted-foreground block text-[10px]">الوحدات المفعّلة</span>
                    <span className="font-black text-foreground font-mono">{enabledModulesCount} وحدة</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-muted-foreground">
                  {plan.highlightsAr.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 pt-3 border-t border-border/60">
                <Button
                  type="button"
                  size="sm"
                  variant={isSelected ? "secondary" : "outline"}
                  disabled={!canManageSubscription && !isSelected}
                  onClick={() => handleSelectPreviewTier(tier)}
                  className="w-full rounded-full text-xs font-bold h-9 cursor-pointer"
                >
                  {isSelected
                    ? "الباقة المختارة للمعاينة"
                    : canManageSubscription
                      ? `معاينة باقة ${plan.nameEn}`
                      : "للمديرين فقط"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. Live ZATCA Subscription Quote Summary */}
      <div className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-primary" />
            <h3 className="text-sm font-black text-foreground">
              ملخص التسعير التقديري والفوترة الإلكترونية (ZATCA Fatoora Phase 2)
            </h3>
          </div>
          <Badge variant="outline" className="rounded-full text-[10px] font-mono">
            {quote.vatExemptionCode ? `Export Zero-Rated (${quote.vatExemptionCode})` : "Standard Tax Invoice — Type 388 (15% VAT)"}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl bg-muted/30 p-3.5 border border-border/60">
            <span className="text-[10px] text-muted-foreground block">المقاعد المفوترة ({quote.monthsInCycle === 12 ? "سنوي" : "شهري"})</span>
            <span className="text-lg font-black font-mono text-foreground">{quote.billedSeats} مقعد</span>
            <span className="text-[10px] text-muted-foreground block mt-0.5">
              السعر الفعلي: {quote.effectiveMonthlyUnitSar.toLocaleString("en-US")} ر.س / موظف
            </span>
          </div>

          <div className="rounded-2xl bg-muted/30 p-3.5 border border-border/60">
            <span className="text-[10px] text-muted-foreground block">إجمالي الخصومات (سنوي + روّاد)</span>
            <span className="text-lg font-black font-mono text-emerald-600">
              -{(quote.annualDiscountSar + quote.pilotPromoDiscountSar).toLocaleString("en-US")} ر.س
            </span>
            <span className="text-[10px] text-muted-foreground block mt-0.5">
              الصافي قبل الضريبة: {quote.netCycleSubtotalSar.toLocaleString("en-US")} ر.س
            </span>
          </div>

          <div className="rounded-2xl bg-muted/30 p-3.5 border border-border/60">
            <span className="text-[10px] text-muted-foreground block">
              ضريبة القيمة المضافة ({Math.round(quote.vatRate * 100)}%)
            </span>
            <span className="text-lg font-black font-mono text-foreground">
              {quote.vatAmountSar.toLocaleString("en-US")} ر.س
            </span>
            <span className="text-[10px] text-muted-foreground block mt-0.5">
              {quote.vatExemptionCode ? `إعفاء تصدير خدمات ${quote.vatExemptionCode}` : "هيئة الزكاة والضريبة والجمارك"}
            </span>
          </div>

          <div className="rounded-2xl bg-primary/10 p-3.5 border border-primary/30">
            <span className="text-[10px] text-primary font-bold block">
              الإجمالي النهائي ({quote.monthsInCycle === 12 ? "للدورة السنوية" : "شهرياً"})
            </span>
            <span className="text-lg font-black font-mono text-primary">
              {quote.grandTotalSar.toLocaleString("en-US")} ر.س
            </span>
            <span className="text-[10px] text-muted-foreground block mt-0.5">
              الاستضافة: {activeFlags.sla.hostingAr}
            </span>
          </div>
        </div>

        {!canManageSubscription && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>عرض للعلم فقط — تعديل الباقة وتغيير خطة الاشتراك يتطلب صلاحية مدير النظام أو مدير الموارد البشرية.</span>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
          <span className="flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5 text-primary" />
            الكيان المسجّل: <strong className="text-foreground">{company?.legalNameAr || "الأندلس"}</strong>
          </span>
          <span className="font-mono">
            Schema v{activeFlags.schemaVersion} • {activeFlags.sla.supportChannelAr}
          </span>
        </div>
      </div>
    </div>
  );
};
