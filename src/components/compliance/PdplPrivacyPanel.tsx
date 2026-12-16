import React, { useState, useMemo } from "react";
import {
  ShieldCheck,
  Lock,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Send,
  MapPin,
  Bot,
  Scale,
} from "lucide-react";
import { toast } from "sonner";
import {
  PDPL_DSAR_SLA_DAYS,
  PDPL_REQUEST_TYPE_META,
  PDPL_RETENTION_SUMMARY,
  VALID_PDPL_REQUEST_TYPES,
  calculateDsarDueDate,
  createDefaultPdplConsents,
  createDsarRequestRecord,
  evaluateErasureEligibility,
  type PdplConsentRecord,
  type PdplDsarRequest,
  type PdplRequestType,
} from "../../lib/domains/compliance/pdpl-consent";

export interface PdplPrivacyPanelProps {
  subjectId: string;
  subjectName: string;
  companyName?: string;
  dpoEmail?: string;
  onRequestSubmitted?: (request: PdplDsarRequest) => void;
}

function loadStoredConsents(subjectId: string): PdplConsentRecord[] {
  const storageKey = `madarx_pdpl_consents_${subjectId}`;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PdplConsentRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Fall back to safe defaults if storage is unavailable
    }
  }
  return createDefaultPdplConsents(subjectId);
}

function saveStoredConsents(subjectId: string, records: PdplConsentRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`madarx_pdpl_consents_${subjectId}`, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

function loadStoredDsarRequests(subjectId: string): PdplDsarRequest[] {
  const storageKey = `madarx_pdpl_dsar_${subjectId}`;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as PdplDsarRequest[];
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}

function saveStoredDsarRequests(subjectId: string, records: PdplDsarRequest[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`madarx_pdpl_dsar_${subjectId}`, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

function formatArabicDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export const PdplPrivacyPanel: React.FC<PdplPrivacyPanelProps> = ({
  subjectId,
  subjectName,
  companyName,
  dpoEmail = "privacy@company.sa",
  onRequestSubmitted,
}) => {
  const safeSubjectId = subjectId.trim() || "emp-self";
  const safeSubjectName = subjectName.trim() || "صاحب البيانات";

  const [consents, setConsents] = useState<PdplConsentRecord[]>(() =>
    loadStoredConsents(safeSubjectId),
  );
  const [dsarRequests, setDsarRequests] = useState<PdplDsarRequest[]>(() =>
    loadStoredDsarRequests(safeSubjectId),
  );
  const [requestType, setRequestType] = useState<PdplRequestType>("access");
  const [details, setDetails] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  const previewDueDateIso = useMemo(() => calculateDsarDueDate(new Date().toISOString()), []);
  const payrollErasure = useMemo(() => evaluateErasureEligibility("payroll_financial"), []);
  const auditErasure = useMemo(() => evaluateErasureEligibility("employee_relations_audit"), []);

  const handleToggleConsent = (consentId: string) => {
    const nowIso = new Date().toISOString();
    setConsents((prev) => {
      const updated = prev.map((item) =>
        item.id === consentId
          ? { ...item, granted: !item.granted, updatedAt: nowIso }
          : item,
      );
      saveStoredConsents(safeSubjectId, updated);
      const changed = updated.find((item) => item.id === consentId);
      if (changed) {
        toast.success(
          changed.granted
            ? `تم تفعيل الموافقة الاختيارية: ${changed.labelAr}`
            : `تم سحب الموافقة الاختيارية: ${changed.labelAr}`,
        );
      }
      return updated;
    });
  };

  const handleSubmitDsar = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    try {
      const created = createDsarRequestRecord({
        subjectId: safeSubjectId,
        subjectName: safeSubjectName,
        requestType,
        details,
      });

      setDsarRequests((prev) => {
        const next = [created, ...prev];
        saveStoredDsarRequests(safeSubjectId, next);
        return next;
      });
      setDetails("");
      onRequestSubmitted?.(created);
      toast.success(
        `تم تسجيل طلبك بنجاح برقم مرجعي ${created.referenceNo} — الموعد الأقصى للرد: ${formatArabicDate(created.dueDate)} (${PDPL_DSAR_SLA_DAYS} يوماً).`,
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "تعذر تسجيل طلب حماية البيانات، يرجى التحقق من المدخلات.";
      setFormError(message);
      toast.error(message);
    }
  };

  return (
    <div data-testid="pdpl-privacy-panel" dir="rtl" className="space-y-5 text-right">
      {/* 1. Concise SDAIA PDPL Privacy Notice */}
      <section className="rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                إشعار الخصوصية وحماية البيانات الشخصية (SDAIA PDPL)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                جهة التحكم: <strong className="text-foreground">{companyName || "المنشأة"}</strong> •
                جهة المعالجة التقنية: <strong className="text-foreground">Focus HRMS</strong> (مدار إكس ERP) •
                مسؤول حماية البيانات: <span className="font-mono">{dpoEmail}</span>
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
            نظام PDPL السعودي • مهلة الرد {PDPL_DSAR_SLA_DAYS} يوماً
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-background/90 border border-border/70 p-3 space-y-1">
            <div className="font-bold text-foreground flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              <span>بيانات الموظف والأساس النظامي</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              تُعالج بياناتك الوظيفية والمالية والتعاقدية لتنفيذ عقد العمل والوفاء بالالتزامات النظامية
              تجاه قوى، مدد (WPS)، التأمينات الاجتماعية (GOSI)، ومقيم دون أي بيع أو تسويق لبياناتك.
            </p>
          </div>

          <div className="rounded-xl bg-background/90 border border-border/70 p-3 space-y-1">
            <div className="font-bold text-foreground flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>التحقق الجغرافي للحضور (GPS Geofencing)</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              تُلتقط إحداثيات الموقع الجغرافي <strong>لحظة تسجيل الحضور أو الانصراف فقط</strong> للتحقق
              من النطاق الجغرافي المعتمد، ولا يتم أي تتبع مستمر للموقع في الخلفية.
            </p>
          </div>

          <div className="rounded-xl bg-background/90 border border-border/70 p-3 space-y-1">
            <div className="font-bold text-foreground flex items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 text-purple-600 shrink-0" />
              <span>الذكاء الاصطناعي والإشراف البشري (AI Safeguards)</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              يعمل المساعد الذكي محلياً بإشراف بشري إلزامي (Human-in-the-Loop) دون اتخاذ قرارات تلقائية،
              مع حجب تام للبيانات الشخصية الفردية عن أي مزود خارجي وفق المادة (29) من PDPL.
            </p>
          </div>

          <div className="rounded-xl bg-background/90 border border-border/70 p-3 space-y-1">
            <div className="font-bold text-foreground flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>حقوقك والشكوى لدى سدايا (SDAIA)</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              لك حق العلم والوصول وطلب نسخة والتصحيح والإتلاف وسحب الموافقة خلال{" "}
              <strong>{PDPL_DSAR_SLA_DAYS} يوماً تقويمياً</strong>، ويحق لك رفع شكوى رسمية إلى{" "}
              <strong>الهيئة السعودية للبيانات والذكاء الاصطناعي (sdaia.gov.sa)</strong>.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Statutory Retention & Erasure Exceptions Summary */}
      <section className="rounded-2xl border border-border/80 bg-card p-4 space-y-2.5">
        <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-primary" />
          مدد الاحتفاظ النظامية واستثناءات الإتلاف (المادة 18 من PDPL)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PDPL_RETENTION_SUMMARY.map((rule) => {
            const eligibility = evaluateErasureEligibility(rule.category);
            return (
              <div
                key={rule.category}
                className="rounded-xl border border-border/70 bg-muted/20 p-2.5 space-y-1 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">{rule.titleAr}</span>
                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-bold shrink-0">
                    {rule.retentionPeriodAr}
                  </span>
                </div>
                <p className="text-muted-foreground leading-relaxed">{rule.legalBasisAr}</p>
                <div className="pt-0.5">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      eligibility.eligible
                        ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {eligibility.eligible
                      ? "قابل للإتلاف / سحب الموافقة الفوري"
                      : "خاضع لمدد حفظ نظامية إلزامية"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Non-Mandatory Consent Preferences Tracker */}
      <section className="rounded-2xl border border-border/80 bg-card p-4 space-y-3">
        <div>
          <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-emerald-600" />
            تفضيلات الموافقة الاختيارية (قابلة للسحب في أي وقت)
          </h4>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            تنطبق هذه الخيارات على المعالجات غير الإلزامية فقط ولا تؤثر على عقد العمل أو صرف الرواتب أو الالتزامات الحكومية.
          </p>
        </div>

        <div className="space-y-2">
          {consents.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-border/70 bg-muted/20 p-3 flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-foreground">{item.labelAr}</p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {item.descriptionAr}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  آخر تحديث: {formatArabicDate(item.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.granted}
                aria-label={item.labelAr}
                data-testid={`pdpl-consent-toggle-${item.purpose}`}
                onClick={() => handleToggleConsent(item.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition shrink-0 ${
                  item.granted
                    ? "bg-emerald-600 text-white hover:bg-emerald-700"
                    : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300"
                }`}
              >
                {item.granted ? "مفعّل" : "مسحوب"}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Live DSAR Submission Form */}
      <section className="rounded-2xl border border-border/80 bg-card p-4 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
              <Send className="h-4 w-4 text-primary" />
              تقديم طلب حقوق صاحب البيانات (DSAR)
            </h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              الموعد النظامي الأقصى للاستجابة عند التقديم اليوم:{" "}
              <strong className="text-foreground">{formatArabicDate(previewDueDateIso)}</strong> (
              {PDPL_DSAR_SLA_DAYS} يوماً تقويمياً)
            </p>
          </div>
        </div>

        <form data-testid="pdpl-dsar-form" onSubmit={handleSubmitDsar} className="space-y-3">
          <div className="space-y-1">
            <label
              htmlFor="pdpl-request-type"
              className="text-[11px] font-bold text-foreground block"
            >
              نوع الطلب النظامي *
            </label>
            <select
              id="pdpl-request-type"
              data-testid="pdpl-dsar-type"
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as PdplRequestType)}
              className="w-full h-9 rounded-xl border border-border/80 bg-background px-3 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              {VALID_PDPL_REQUEST_TYPES.map((typeKey) => (
                <option key={typeKey} value={typeKey}>
                  {PDPL_REQUEST_TYPE_META[typeKey].labelAr}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-muted-foreground">
              {PDPL_REQUEST_TYPE_META[requestType].articleAr} —{" "}
              {PDPL_REQUEST_TYPE_META[requestType].descriptionAr}
            </p>
          </div>

          {requestType === "erasure" && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-[11px] text-amber-950 dark:text-amber-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                <span>تنويه مهم حول استثناءات الحفظ النظامي (المادة 18):</span>
              </div>
              <p className="leading-relaxed">• {payrollErasure.explanationAr}</p>
              <p className="leading-relaxed">• {auditErasure.explanationAr}</p>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="pdpl-dsar-details" className="text-[11px] font-bold text-foreground block">
              تفاصيل الطلب والنطاق المطلوب *
            </label>
            <textarea
              id="pdpl-dsar-details"
              data-testid="pdpl-dsar-details"
              rows={3}
              value={details}
              onChange={(e) => {
                setDetails(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="مثال: أرغب في الحصول على نسخة PDF من بياناتي الشخصية وسجل الإجازات والوثائق..."
              className="w-full rounded-xl border border-border/80 bg-background p-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {formError && (
            <p className="text-xs font-bold text-destructive flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{formError}</span>
            </p>
          )}

          <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
            <span className="text-[10px] text-muted-foreground">
              يُوثق الطلب فوراً بحالة «تم الاستلام» ويُحال لمسؤول حماية البيانات (DPO).
            </span>
            <button
              type="submit"
              data-testid="pdpl-dsar-submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition shadow-xs"
            >
              <Send className="h-3.5 w-3.5" />
              إرسال طلب الخصوصية (DSAR)
            </button>
          </div>
        </form>

        {/* Submitted DSAR Requests History */}
        {dsarRequests.length > 0 && (
          <div className="pt-3 border-t border-border/70 space-y-2">
            <h5 className="text-[11px] font-black text-foreground">
              طلبات الخصوصية المسجلة ({dsarRequests.length})
            </h5>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {dsarRequests.map((req) => (
                <div
                  key={req.id}
                  data-testid="pdpl-dsar-item"
                  className="rounded-xl border border-border/70 bg-muted/20 p-2.5 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono font-bold text-primary">{req.referenceNo}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                      <CheckCircle2 className="h-3 w-3" />
                      تم الاستلام ({req.status})
                    </span>
                  </div>
                  <p className="font-bold text-foreground">
                    {PDPL_REQUEST_TYPE_META[req.requestType].labelAr}
                  </p>
                  <p className="text-muted-foreground line-clamp-2">{req.details}</p>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-0.5">
                    <span>تاريخ التقديم: {formatArabicDate(req.submittedAt)}</span>
                    <span>الحد الأقصى للرد: {formatArabicDate(req.dueDate)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
