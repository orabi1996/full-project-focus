// ============================================================================
// MADARX ENTERPRISE INTEGRATION HUB
// SPRINT 7 (TRACK 2): SAUDI GOV & BANK COMMERCIAL LAUNCH READINESS CENTER
// Truthful Executive Readiness Dashboard for GOSI, Qiwa, Muqeem, Mudad,
// 7-Bank Saudi WPS, PDPL KSA Cloud Residency & VAPT Certification.
// ============================================================================

import React, { useMemo } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Landmark,
  Lock,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  ConnectorStatus,
  IntegrationConnector,
  validateConnectorConfig,
} from "../../lib/domains/integrations";
import { SAUDI_BANK_WPS_TEMPLATES } from "../../lib/utils/export-helpers";

export type SaudiCoreConnectorType = "gosi" | "qiwa" | "muqeem" | "mudad" | "wps_sif";

export interface SaudiCoreConnectorSpec {
  connectorType: SaudiCoreConnectorType;
  providerCode: string;
  nameAr: string;
  nameEn: string;
  authorityAr: string;
  requiredCredentialsHintAr: string;
  priorityRank: number;
}

export const SAUDI_CORE_CONNECTOR_SPECS: readonly SaudiCoreConnectorSpec[] = [
  {
    connectorType: "gosi",
    providerCode: "GOSI_SA",
    nameAr: "التأمينات الاجتماعية (GOSI)",
    nameEn: "General Organization for Social Insurance",
    authorityAr: "المؤسسة العامة للتأمينات الاجتماعية",
    requiredCredentialsHintAr: "رقم اشتراك المنشأة (Establishment ID) + مفتاح ربط بوابة GOSI API",
    priorityRank: 2,
  },
  {
    connectorType: "qiwa",
    providerCode: "QIWA_MHRSD",
    nameAr: "منصة قوى (Qiwa MHRSD)",
    nameEn: "Qiwa MHRSD Platform",
    authorityAr: "وزارة الموارد البشرية والتنمية الاجتماعية",
    requiredCredentialsHintAr: "الرقم الموحد للمنشأة (700) + مفتاح API لتوثيق العقود ونطاقات",
    priorityRank: 3,
  },
  {
    connectorType: "muqeem",
    providerCode: "MUQEEM_ELM",
    nameAr: "منصة مقيم (Muqeem / Elm)",
    nameEn: "Muqeem / Elm Residency Gateway",
    authorityAr: "شركة عِلم — بوابة الجوازات والإقامات",
    requiredCredentialsHintAr: "رقم المنشأة لدى عِلم + مفتاح مصادقة التحقق من الإقامة والتأشيرات",
    priorityRank: 5,
  },
  {
    connectorType: "mudad",
    providerCode: "MUDAD_COMPLIANCE",
    nameAr: "منصة مَدَد (Mudad WPS)",
    nameEn: "Mudad Compliance & Wage Protection",
    authorityAr: "منصة مَدَد — الالتزام وحماية الأجور",
    requiredCredentialsHintAr: "رقم المنشأة في مَدَد + مفتاح الربط لرفع ومطابقة ملفات حماية الأجور",
    priorityRank: 4,
  },
  {
    connectorType: "wps_sif",
    providerCode: "SA_WPS_SIF",
    nameAr: "ملف حماية الأجور (WPS SIF)",
    nameEn: "Saudi Wage Protection System SIF Generator",
    authorityAr: "البنك المركزي السعودي (SAMA) — 7 بنوك سعودية",
    requiredCredentialsHintAr: "رقم مكتب العمل، رمز البنك السعودي (SARIE/SWIFT)، وآيبان حساب الرواتب",
    priorityRank: 1,
  },
] as const;

export const SAUDI_RECOMMENDATION_PRIORITY: readonly SaudiCoreConnectorType[] = [
  "wps_sif",
  "gosi",
  "qiwa",
  "mudad",
  "muqeem",
] as const;

export interface SaudiReadinessConnectorItem {
  connectorType: SaudiCoreConnectorType;
  providerCode: string;
  nameAr: string;
  nameEn: string;
  authorityAr: string;
  status: ConnectorStatus;
  readinessWeight: number;
  requiredCredentialsHintAr: string;
  missingRequirements: string[];
  nextStepLabel: string;
  priorityRank: number;
  connector: IntegrationConnector | null;
}

export type CommercialChecklistStatus = "ready" | "in_progress" | "pending";

export interface SaudiCommercialChecklistItem {
  id: string;
  titleAr: string;
  subtitleAr: string;
  status: CommercialChecklistStatus;
  statusLabelAr: string;
  evidenceNoteAr: string;
}

export interface SaudiCommercialReadinessReport {
  overallPercent: number;
  connectedCount: number;
  configuredCount: number;
  pendingCount: number;
  totalCoreConnectors: number;
  supportedSaudiBanksCount: number;
  items: SaudiReadinessConnectorItem[];
  nextRecommendedConnector: SaudiReadinessConnectorItem | null;
  infraChecklist: SaudiCommercialChecklistItem[];
}

function getConnectorWeight(status: ConnectorStatus): number {
  if (status === "connected") return 100;
  if (status === "configured") return 60;
  return 0;
}

function getNextStepLabel(status: ConnectorStatus): string {
  switch (status) {
    case "connected":
      return "متصل وموثق — جاهز للتشغيل الإنتاجي";
    case "configured":
      return "تشغيل اختبار الاتصال لاعتماد الجاهزية الفعلية";
    case "failed":
    case "degraded":
      return "مراجعة بيانات الاعتماد ومعالجة سبب فشل الاختبار";
    case "testing":
      return "جاري التحقق من استجابة نقطة النهاية";
    case "disabled":
      return "تفعيل الموصل وإكمال بيانات الاعتماد";
    case "not_configured":
    default:
      return "إدخال بيانات الاعتماد الوزارية وحفظ الإعدادات";
  }
}

/**
 * Pure, deterministic evaluator for Saudi Commercial Launch Readiness.
 * Strictly truthful:
 * - connected = 100%, configured = 60%, not_configured / failed / other = 0%.
 * - Never marks PDPL KSA Cloud Residency or VAPT Certification as ready from client state alone.
 */
export function computeSaudiCommercialReadiness(
  connectors: IntegrationConnector[]
): SaudiCommercialReadinessReport {
  const byType = new Map<string, IntegrationConnector>();
  for (const connector of connectors || []) {
    byType.set(connector.connectorType, connector);
  }

  const items: SaudiReadinessConnectorItem[] = SAUDI_CORE_CONNECTOR_SPECS.map((spec) => {
    const liveConnector = byType.get(spec.connectorType) ?? null;
    const status: ConnectorStatus = liveConnector?.status ?? "not_configured";
    const validation = validateConnectorConfig(
      spec.connectorType,
      liveConnector?.configuration ?? {}
    );

    const missingRequirements: string[] = [...validation.missingFields];
    if (status === "configured") {
      missingRequirements.push("يلزم اجتياز اختبار الاتصال المباشر (Live Connection Test)");
    } else if (status === "failed" || status === "degraded") {
      if (missingRequirements.length === 0) {
        missingRequirements.push("فشل آخر اختبار اتصال — يلزم إعادة التحقق من الصلاحيات ونقطة النهاية");
      }
    }

    return {
      connectorType: spec.connectorType,
      providerCode: liveConnector?.providerCode ?? spec.providerCode,
      nameAr: liveConnector?.nameAr ?? spec.nameAr,
      nameEn: liveConnector?.nameEn ?? spec.nameEn,
      authorityAr: spec.authorityAr,
      status,
      readinessWeight: getConnectorWeight(status),
      requiredCredentialsHintAr: spec.requiredCredentialsHintAr,
      missingRequirements,
      nextStepLabel: getNextStepLabel(status),
      priorityRank: spec.priorityRank,
      connector: liveConnector,
    };
  });

  const totalCoreConnectors = items.length;
  const connectedCount = items.filter((item) => item.status === "connected").length;
  const configuredCount = items.filter((item) => item.status === "configured").length;
  const pendingCount = totalCoreConnectors - connectedCount - configuredCount;

  const totalWeight = items.reduce((sum, item) => sum + item.readinessWeight, 0);
  const overallPercent =
    totalCoreConnectors > 0 ? Math.round(totalWeight / totalCoreConnectors) : 0;

  // Determine highest-priority non-connected Saudi connector:
  // Priority order: wps_sif -> gosi -> qiwa -> mudad -> muqeem
  let nextRecommendedConnector: SaudiReadinessConnectorItem | null = null;
  for (const priorityType of SAUDI_RECOMMENDATION_PRIORITY) {
    const candidate = items.find((item) => item.connectorType === priorityType);
    if (candidate && candidate.status !== "connected") {
      nextRecommendedConnector = candidate;
      break;
    }
  }

  const supportedSaudiBanksCount = Object.keys(SAUDI_BANK_WPS_TEMPLATES).length;
  const wpsItem = items.find((item) => item.connectorType === "wps_sif");
  const wpsChecklistStatus: CommercialChecklistStatus =
    wpsItem?.status === "connected"
      ? "ready"
      : wpsItem?.status === "configured"
        ? "in_progress"
        : "pending";

  const govItems = items.filter((item) => item.connectorType !== "wps_sif");
  const govConnectedCount = govItems.filter((item) => item.status === "connected").length;
  const govConfiguredOrConnectedCount = govItems.filter(
    (item) => item.status === "connected" || item.status === "configured"
  ).length;
  const govChecklistStatus: CommercialChecklistStatus =
    govConnectedCount === govItems.length
      ? "ready"
      : govConfiguredOrConnectedCount > 0
        ? "in_progress"
        : "pending";

  const infraChecklist: SaudiCommercialChecklistItem[] = [
    {
      id: "ksa-wps-7-banks",
      titleAr: `الربط البنكي WPS لـ ${supportedSaudiBanksCount} بنوك سعودية`,
      subtitleAr:
        "قوالب SIF متوافقة مع الراجحي، الأهلي SNB، الإنماء، الرياض، ساب SAB، العربي ANB، والفرنسي BSF.",
      status: wpsChecklistStatus,
      statusLabelAr:
        wpsChecklistStatus === "ready"
          ? "موثق وجاهز"
          : wpsChecklistStatus === "in_progress"
            ? "القوالب مهيأة — يتطلب اختبار"
            : "يتطلب إعداد",
      evidenceNoteAr: `مُفعّل لـ ${supportedSaudiBanksCount} بنوك محلية (SAMA / SARIE).`,
    },
    {
      id: "ksa-pdpl-residency",
      titleAr: "استضافة سحابية داخل المملكة (PDPL Cloud Residency)",
      subtitleAr:
        "توطين قواعد البيانات والنسخ الاحتياطي داخل منطقة سحابية سعودية وفق نظام حماية البيانات الشخصية (سدايا).",
      status: "pending",
      statusLabelAr: "يتطلب اعتماد بنية تحتية",
      evidenceNoteAr: "يتطلب تأكيد منطقة الاستضافة داخل المملكة (Riyadh Region) وتوقيع اتفاقية المعالجة.",
    },
    {
      id: "ksa-vapt-certification",
      titleAr: "اختبار الاختراق الأمني (VAPT Certification)",
      subtitleAr:
        "شهادة فحص الثغرات واختبار الاختراق من جهة أمن سيبراني معتمدة (NCA ECC / SAMA CSF) قبل الإطلاق.",
      status: "pending",
      statusLabelAr: "مطلوب قبل الإطلاق التجاري",
      evidenceNoteAr: "يتطلب إرفاق تقرير VAPT المعتمد وإغلاق كافة الملاحظات الحرجة وعالية الخطورة.",
    },
    {
      id: "ksa-gov-production-credentials",
      titleAr: "صلاحيات الإنتاج للجهات الحكومية (GOSI / Qiwa / Muqeem / Mudad)",
      subtitleAr:
        "تفعيل مفاتيح الإنتاج الحقيقية وأرقام المنشآت الموثقة واجتياز اختبار الاتصال لكل بوابة حكومية.",
      status: govChecklistStatus,
      statusLabelAr:
        govChecklistStatus === "ready"
          ? "مكتمل (4/4 موثق)"
          : govChecklistStatus === "in_progress"
            ? `جزئي (${govConnectedCount} متصل، ${govConfiguredOrConnectedCount - govConnectedCount} مهيأ)`
            : "غير مهيأ (0/4)",
      evidenceNoteAr: `الحالة الفعلية: ${govConnectedCount} من 4 بوابات حكومية موثقة باختبار اتصال ناجح.`,
    },
  ];

  return {
    overallPercent,
    connectedCount,
    configuredCount,
    pendingCount,
    totalCoreConnectors,
    supportedSaudiBanksCount,
    items,
    nextRecommendedConnector,
    infraChecklist,
  };
}

export interface SaudiGovLaunchReadinessPanelProps {
  connectors: IntegrationConnector[];
  canManage: boolean;
  onConfigureConnector: (connector: IntegrationConnector) => void;
  onTestConnector: (connector: IntegrationConnector) => void;
  isTestingConnectorId?: string | null;
}

function renderTruthfulStatusBadge(status: ConnectorStatus) {
  switch (status) {
    case "connected":
      return (
        <Badge
          variant="outline"
          className="text-emerald-700 bg-emerald-500/10 text-[10px] rounded-full px-2.5 font-bold border-emerald-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 ml-1.5 inline-block" />
          متصل وموثق
        </Badge>
      );
    case "configured":
      return (
        <Badge
          variant="outline"
          className="text-blue-700 bg-blue-500/10 text-[10px] rounded-full px-2.5 font-bold border-blue-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 ml-1.5 inline-block" />
          مهيأ (بانتظار الاختبار)
        </Badge>
      );
    case "failed":
    case "degraded":
      return (
        <Badge
          variant="outline"
          className="text-rose-700 bg-rose-500/10 text-[10px] rounded-full px-2.5 font-bold border-rose-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 ml-1.5 inline-block" />
          فشل الاتصال
        </Badge>
      );
    case "testing":
      return (
        <Badge
          variant="outline"
          className="text-purple-700 bg-purple-500/10 text-[10px] rounded-full px-2.5 font-bold border-purple-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-purple-500 ml-1.5 inline-block animate-pulse" />
          جاري الاختبار
        </Badge>
      );
    case "disabled":
      return (
        <Badge
          variant="outline"
          className="text-muted-foreground bg-muted/40 text-[10px] rounded-full px-2.5 font-bold border-border"
        >
          معطل
        </Badge>
      );
    case "not_configured":
    default:
      return (
        <Badge
          variant="outline"
          className="text-amber-700 bg-amber-500/10 text-[10px] rounded-full px-2.5 font-bold border-amber-200"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 ml-1.5 inline-block" />
          يتطلب إعداد الربط
        </Badge>
      );
  }
}

function renderChecklistStatusBadge(status: CommercialChecklistStatus, labelAr: string) {
  if (status === "ready") {
    return (
      <Badge
        variant="outline"
        className="text-emerald-700 bg-emerald-500/10 border-emerald-200 text-[10px] rounded-full px-2.5 font-bold shrink-0"
      >
        <CheckCircle2 className="h-3 w-3 ml-1 inline-block" />
        {labelAr}
      </Badge>
    );
  }
  if (status === "in_progress") {
    return (
      <Badge
        variant="outline"
        className="text-blue-700 bg-blue-500/10 border-blue-200 text-[10px] rounded-full px-2.5 font-bold shrink-0"
      >
        <Clock className="h-3 w-3 ml-1 inline-block" />
        {labelAr}
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="text-amber-700 bg-amber-500/10 border-amber-200 text-[10px] rounded-full px-2.5 font-bold shrink-0"
    >
      <AlertTriangle className="h-3 w-3 ml-1 inline-block" />
      {labelAr}
    </Badge>
  );
}

function getChecklistIcon(itemId: string) {
  switch (itemId) {
    case "ksa-wps-7-banks":
      return <Landmark className="h-4 w-4 text-emerald-600" />;
    case "ksa-pdpl-residency":
      return <Server className="h-4 w-4 text-blue-600" />;
    case "ksa-vapt-certification":
      return <Lock className="h-4 w-4 text-amber-600" />;
    default:
      return <Building2 className="h-4 w-4 text-primary" />;
  }
}

export const SaudiGovLaunchReadinessPanel: React.FC<SaudiGovLaunchReadinessPanelProps> = ({
  connectors,
  canManage,
  onConfigureConnector,
  onTestConnector,
  isTestingConnectorId = null,
}) => {
  const readiness = useMemo(
    () => computeSaudiCommercialReadiness(connectors),
    [connectors]
  );

  const saudiBanks = useMemo(() => Object.values(SAUDI_BANK_WPS_TEMPLATES), []);

  const scoreToneClass =
    readiness.overallPercent >= 80
      ? "bg-emerald-500"
      : readiness.overallPercent >= 40
        ? "bg-blue-500"
        : "bg-amber-500";

  const scoreTextClass =
    readiness.overallPercent >= 80
      ? "text-emerald-700"
      : readiness.overallPercent >= 40
        ? "text-blue-700"
        : "text-amber-700";

  return (
    <section
      dir="rtl"
      data-testid="saudi-gov-launch-readiness-panel"
      className="rounded-3xl border border-border/80 bg-card p-6 shadow-xs space-y-5"
    >
      {/* Header & Overall Readiness Score Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border/60 pb-5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-9 w-9 rounded-2xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-foreground">
                مركز جاهزية الإطلاق التجاري السعودي (KSA Gov & Bank Readiness)
              </h2>
              <p className="text-xs text-muted-foreground font-medium">
                تقييم فعلي وموثق للربط الحكومي (GOSI، قوى، مقيم، مَدَد) وحماية الأجور لـ{" "}
                {readiness.supportedSaudiBanksCount} بنوك سعودية، مع متطلبات PDPL و VAPT
              </p>
            </div>
          </div>
        </div>

        {/* Score Pill & Counts */}
        <div
          data-testid="saudi-readiness-score"
          className="rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 min-w-[270px] space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-foreground">
              مؤشر جاهزية الربط السعودي
            </span>
            <span className={`text-lg font-black font-mono ${scoreTextClass}`}>
              {readiness.overallPercent}%
            </span>
          </div>

          <div
            className="w-full h-2.5 rounded-full bg-muted overflow-hidden"
            role="progressbar"
            aria-valuenow={readiness.overallPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="نسبة جاهزية الربط الحكومي والبنكي السعودي"
          >
            <div
              className={`h-full rounded-full transition-all duration-300 ${scoreToneClass}`}
              style={{ width: `${readiness.overallPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-bold pt-0.5">
            <span className="text-emerald-700">
              متصل: <span className="font-mono">{readiness.connectedCount}</span>
            </span>
            <span className="text-blue-700">
              مهيأ: <span className="font-mono">{readiness.configuredCount}</span>
            </span>
            <span className="text-amber-700">
              يتطلب إعداد: <span className="font-mono">{readiness.pendingCount}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Next Recommended Action Banner */}
      {readiness.nextRecommendedConnector ? (
        <div className="rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5">
              <p className="font-black text-foreground">
                الخطوة التالية الموصى بها:{" "}
                <span className="text-primary">
                  {readiness.nextRecommendedConnector.nameAr}
                </span>
              </p>
              <p className="text-[11px] text-muted-foreground font-medium">
                {readiness.nextRecommendedConnector.nextStepLabel} —{" "}
                {readiness.nextRecommendedConnector.requiredCredentialsHintAr}
              </p>
            </div>
          </div>
          {readiness.nextRecommendedConnector.connector && (
            <div className="flex items-center gap-2 shrink-0">
              {readiness.nextRecommendedConnector.status === "configured" ? (
                <Button
                  size="sm"
                  disabled={
                    !canManage ||
                    isTestingConnectorId === readiness.nextRecommendedConnector.connector.id
                  }
                  onClick={() =>
                    readiness.nextRecommendedConnector?.connector &&
                    onTestConnector(readiness.nextRecommendedConnector.connector)
                  }
                  className="rounded-full text-xs font-bold h-8 px-4 gap-1.5"
                >
                  <Activity className="h-3.5 w-3.5" />
                  اختبار الاتصال الآن
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={!canManage}
                  onClick={() =>
                    readiness.nextRecommendedConnector?.connector &&
                    onConfigureConnector(readiness.nextRecommendedConnector.connector)
                  }
                  className="rounded-full text-xs font-bold h-8 px-4 gap-1.5"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  إعداد الربط الآن
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-800 font-bold">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            كافة الموصلات السعودية الخمسة (WPS SIF، GOSI، قوى، مَدَد، مقيم) متصلة وموثقة بنجاح.
          </span>
        </div>
      )}

      {/* 5 Core Saudi Connectors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {readiness.items.map((item) => {
          const isTesting =
            Boolean(isTestingConnectorId) &&
            item.connector?.id === isTestingConnectorId;
          const actionsDisabled = !canManage || !item.connector;

          return (
            <div
              key={item.connectorType}
              data-testid={`saudi-connector-card-${item.connectorType}`}
              className="rounded-2xl border border-border/75 bg-muted/15 p-4 flex flex-col justify-between gap-3 hover:border-primary/40 transition-colors"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <h3 className="font-black text-xs text-foreground truncate">
                      {item.nameAr}
                    </h3>
                    <p className="text-[10px] text-muted-foreground font-medium">
                      {item.authorityAr}
                    </p>
                  </div>
                  {renderTruthfulStatusBadge(item.status)}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-muted-foreground bg-card/80 border border-border/50 rounded-xl px-2.5 py-1.5">
                  <span>المزود: {item.providerCode}</span>
                  <span className="font-bold text-foreground">
                    الوزن: {item.readinessWeight}%
                  </span>
                </div>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  <span className="font-bold text-foreground">المتطلبات: </span>
                  {item.requiredCredentialsHintAr}
                </p>

                {item.connectorType === "wps_sif" && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {saudiBanks.map((bank) => (
                      <span
                        key={bank.key}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-800 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold"
                        title={`${bank.nameAr} (${bank.swiftBic})`}
                      >
                        <FileSpreadsheet className="h-2.5 w-2.5" />
                        {bank.bankCode}
                      </span>
                    ))}
                  </div>
                )}

                {item.missingRequirements.length > 0 && item.status !== "connected" && (
                  <div className="rounded-xl bg-amber-500/5 border border-amber-500/20 px-2.5 py-2 space-y-1">
                    <span className="text-[10px] font-black text-amber-800 block">
                      الإجراء المطلوب: {item.nextStepLabel}
                    </span>
                    <ul className="space-y-0.5 text-[10px] text-muted-foreground list-disc list-inside">
                      {item.missingRequirements.slice(0, 2).map((req) => (
                        <li key={req}>{req}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-border/50">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={actionsDisabled}
                  onClick={() => item.connector && onConfigureConnector(item.connector)}
                  className="rounded-full text-[11px] font-bold h-8 px-3 gap-1.5 flex-1 border-border/80 hover:bg-secondary"
                >
                  <Sliders className="h-3.5 w-3.5 text-primary" />
                  إعداد الربط
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={actionsDisabled || isTesting}
                  onClick={() => item.connector && onTestConnector(item.connector)}
                  className="rounded-full text-[11px] font-bold h-8 px-3 gap-1.5 flex-1 text-primary hover:bg-primary/10"
                >
                  <Activity className="h-3.5 w-3.5" />
                  {isTesting ? "جاري الاختبار..." : "اختبار الاتصال"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact Commercial Rollout Checklist (PDPL Cloud Residency & VAPT) */}
      <div
        data-testid="saudi-commercial-launch-checklist"
        className="rounded-2xl border border-border/75 bg-muted/20 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h3 className="text-xs font-black text-foreground">
              متطلبات الإطلاق التجاري الكامل (السعودية)
            </h3>
          </div>
          <span className="text-[10px] text-muted-foreground font-bold">
            حوكمة شفافة — لا يتم اعتماد البنود السيادية إلا بتوثيق رسمي
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {readiness.infraChecklist.map((entry) => (
            <div
              key={entry.id}
              data-testid={`saudi-checklist-item-${entry.id}`}
              className="rounded-2xl border border-border/60 bg-card p-3.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-7 w-7 rounded-xl bg-muted/50 flex items-center justify-center shrink-0">
                    {getChecklistIcon(entry.id)}
                  </div>
                  <h4 className="text-xs font-black text-foreground leading-snug">
                    {entry.titleAr}
                  </h4>
                </div>
                {renderChecklistStatusBadge(entry.status, entry.statusLabelAr)}
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {entry.subtitleAr}
              </p>
              <p className="text-[10px] font-semibold text-foreground/80 bg-muted/30 rounded-lg px-2.5 py-1">
                {entry.evidenceNoteAr}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
