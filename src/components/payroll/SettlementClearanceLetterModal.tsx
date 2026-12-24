import React, { useRef } from "react";
import {
  FileCheck2,
  Printer,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Building2,
} from "lucide-react";
import { toast } from "sonner";
import type { FinalSettlementRecord } from "@/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { AppLogo } from "@/components/common/AppLogo";
import { buildPrintTitle, renderPrintDocument } from "@/lib/utils/print-window";

export interface SettlementClearanceLetterModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settlement: FinalSettlementRecord | null;
  companyNameAr: string;
  companyNameEn?: string;
  crNumber?: string;
  currency?: string;
}

/**
 * Optional extended runtime properties that callers or database projections
 * may attach onto a FinalSettlementRecord without mutating the core interface.
 */
type SettlementWithOptionalExtras = FinalSettlementRecord & {
  employeeNo?: string;
  nationalIdOrIqama?: string;
  jobTitleAr?: string;
  departmentName?: string;
  hireDate?: string;
  separationType?: string;
  terminationReason?: string;
  loansDeduction?: number;
  otherDeductions?: number;
  otherEntitlements?: number;
  referenceNumber?: string;
  issuedAt?: string;
};

const SEPARATION_REASON_LABELS: Record<string, string> = {
  termination_by_employer: "إنهاء الخدمة من قِبل صاحب العمل (المادة 84)",
  contract_expiration: "انتهاء مدة عقد العمل المحدد (المادة 84)",
  resignation: "استقالة الموظف (المادة 85)",
  force_majeure: "إنهاء بسبب القوة القاهرة (المادة 87)",
  female_marriage: "إنهاء عقد العاملة بسبب الزواج أو الوضع (المادة 87)",
  mutual_agreement: "إنهاء بالتراضي بين الطرفين (المادة 74)",
  retirement: "بلوغ سن التقاعد النظامي",
};

const SETTLEMENT_STATUS_META: Record<
  FinalSettlementRecord["status"],
  { labelAr: string; toneClass: string; printTone: string }
> = {
  draft: {
    labelAr: "مسودة أولية",
    toneClass: "bg-amber-50 text-amber-800 border-amber-300",
    printTone: "status-amber",
  },
  pending_approval: {
    labelAr: "قيد الاعتماد المالي والإداري",
    toneClass: "bg-sky-50 text-sky-800 border-sky-300",
    printTone: "status-sky",
  },
  approved: {
    labelAr: "معتمدة للصرف النهائي",
    toneClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
    printTone: "status-emerald",
  },
  paid: {
    labelAr: "مصروفة ومغلقة نهائياً",
    toneClass: "bg-emerald-100 text-emerald-900 border-emerald-400",
    printTone: "status-emerald",
  },
};

const CURRENCY_LABELS: Record<string, string> = {
  SAR: "ر.س",
  EGP: "ج.م",
  AED: "د.إ",
  KWD: "د.ك",
  QAR: "ر.ق",
  BHD: "د.ب",
  OMR: "ر.ع",
  JOD: "د.أ",
  USD: "USD",
};

function resolveCurrencyLabel(currency?: string): string {
  const code = (currency || "SAR").trim().toUpperCase();
  return CURRENCY_LABELS[code] || code;
}

function formatAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatServiceDurationAr(years: number, months: number): string {
  const y = Math.max(0, Math.floor(Number.isFinite(years) ? years : 0));
  const m = Math.max(0, Math.floor(Number.isFinite(months) ? months : 0));
  const parts: string[] = [];

  if (y > 0) {
    parts.push(y === 1 ? "سنة واحدة" : y === 2 ? "سنتان" : `${y} سنوات`);
  }
  if (m > 0) {
    parts.push(m === 1 ? "شهر واحد" : m === 2 ? "شهران" : `${m} أشهر`);
  }

  return parts.length > 0 ? parts.join(" و ") : "أقل من شهر";
}

function resolveSeparationReason(settlement: SettlementWithOptionalExtras): string {
  if (settlement.terminationReason?.trim()) {
    return settlement.terminationReason.trim();
  }
  if (settlement.separationType) {
    const mapped = SEPARATION_REASON_LABELS[settlement.separationType];
    if (mapped) return mapped;
  }
  if (settlement.eosbNotes?.trim()) {
    return settlement.eosbNotes.trim();
  }
  return "إنهاء علاقة تعاقدية وفق نظام العمل السعودي";
}

function resolveReferenceNumber(settlement: SettlementWithOptionalExtras): string {
  if (settlement.referenceNumber?.trim()) {
    return settlement.referenceNumber.trim();
  }
  const suffix = (settlement.id || "00000000").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
  return `EOSB-${suffix || "SETTLE"}`;
}

/**
 * Self-contained RTL print stylesheet for the isolated print window.
 * Uses semantic `.scl-*` classes so A4 layout, borders, badges, tables,
 * and signature blocks render accurately without relying on external stylesheets.
 */
const SETTLEMENT_PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 12mm;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  direction: rtl;
  font-family: "Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, system-ui, sans-serif; font-variant-numeric: tabular-nums;
  font-size: 12px;
  line-height: 1.65;
}
h1, h2, h3, .scl-title, .scl-company-ar {
  font-family: "Inter", "Readex Pro", sans-serif;
}
.scl-sheet {
  width: 100%;
  max-width: 190mm;
  margin: 0 auto;
  padding: 18px 20px;
  background: #ffffff;
  color: #0f172a;
}
.scl-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 2px solid #0f172a;
  padding-bottom: 12px;
  margin-bottom: 14px;
}
.scl-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.scl-logo {
  display: inline-flex;
  align-items: center;
}
.scl-logo svg {
  width: 38px;
  height: 38px;
}
.scl-company-ar {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
}
.scl-company-en {
  margin: 1px 0 0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  direction: ltr;
  text-align: right;
}
.scl-cr {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: #475569;
}
.scl-meta {
  text-align: left;
  font-size: 11px;
  line-height: 1.6;
  color: #334155;
  white-space: nowrap;
}
.scl-meta-ref {
  margin: 0;
  font-weight: 800;
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.scl-meta-date {
  margin: 2px 0 0;
}
.scl-title-banner {
  text-align: center;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-top: 2px solid #0f172a;
  border-bottom: 2px solid #0f172a;
  background: #f8fafc;
}
.scl-title-main {
  margin: 0;
  font-size: 15px;
  font-weight: 900;
  color: #0f172a;
}
.scl-title-sub {
  margin: 3px 0 0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.scl-warning {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  margin-bottom: 12px;
  border: 1px solid #f59e0b;
  border-radius: 8px;
  background: #fffbeb;
  color: #92400e;
  font-size: 11px;
  font-weight: 700;
}
.scl-warning svg {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
  margin-top: 2px;
}
.scl-section-title {
  margin: 12px 0 7px;
  font-size: 12.5px;
  font-weight: 800;
  color: #0f172a;
  display: flex;
  align-items: center;
  gap: 6px;
}
.scl-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  padding: 11px 13px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  background: #f8fafc;
  margin-bottom: 14px;
}
.scl-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.scl-field-span {
  grid-column: span 2;
}
.scl-field-label {
  font-size: 10px;
  font-weight: 600;
  color: #64748b;
}
.scl-field-value {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
}
.scl-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.scl-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.scl-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  font-size: 10.5px;
  font-weight: 700;
  background: #f8fafc;
  color: #1e293b;
}
.scl-badge svg {
  width: 12px;
  height: 12px;
}
.scl-badge.status-emerald {
  background: #ecfdf5;
  border-color: #6ee7b7;
  color: #065f46;
}
.scl-badge.status-amber {
  background: #fffbeb;
  border-color: #fcd34d;
  color: #92400e;
}
.scl-badge.status-sky {
  background: #f0f9ff;
  border-color: #7dd3fc;
  color: #075985;
}
.scl-table {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 14px;
  font-size: 11.5px;
}
.scl-table th,
.scl-table td {
  border: 1px solid #cbd5e1;
  padding: 7px 10px;
  text-align: right;
}
.scl-table thead th {
  background: #f1f5f9;
  font-weight: 800;
  color: #0f172a;
}
.scl-table .scl-col-amount {
  text-align: left;
  width: 155px;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
}
.scl-row-positive .scl-col-amount {
  color: #047857;
}
.scl-row-deduction .scl-col-amount {
  color: #b91c1c;
}
.scl-row-subtotal {
  background: #f8fafc;
  font-weight: 800;
}
.scl-row-total {
  background: #0f172a;
  color: #ffffff;
}
.scl-row-total td {
  border-color: #0f172a;
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 900;
  color: #ffffff;
}
.scl-legal {
  padding: 11px 14px;
  border: 1px solid #94a3b8;
  border-right: 4px solid #0f172a;
  border-radius: 8px;
  background: #f8fafc;
  margin-bottom: 16px;
  text-align: justify;
  font-size: 11.5px;
  line-height: 1.75;
  color: #1e293b;
}
.scl-legal-heading {
  margin: 0 0 4px;
  font-size: 12px;
  font-weight: 800;
  color: #0f172a;
}
.scl-legal p {
  margin: 0;
}
.scl-signatures {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 2px solid #0f172a;
  page-break-inside: avoid;
}
.scl-sig-box {
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 10px;
  text-align: center;
  min-height: 112px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #ffffff;
}
.scl-sig-role {
  font-size: 11.5px;
  font-weight: 800;
  color: #0f172a;
}
.scl-sig-name {
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  margin-top: 2px;
}
.scl-sig-line {
  border-bottom: 1px dashed #64748b;
  height: 30px;
  margin: 8px 6px 4px;
}
.scl-sig-date {
  font-size: 10px;
  color: #64748b;
}
.scl-footer {
  margin-top: 14px;
  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  color: #64748b;
}
.scl-footer svg {
  width: 13px;
  height: 13px;
}
@media print {
  .scl-sheet {
    padding: 0;
    max-width: none;
  }
}
`;

export const SettlementClearanceLetterModal: React.FC<SettlementClearanceLetterModalProps> = ({
  open,
  onOpenChange,
  settlement,
  companyNameAr,
  companyNameEn,
  crNumber,
  currency = "SAR",
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);

  if (!settlement) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md rounded-2xl" dir="rtl">
          <DialogTitle className="text-base font-bold">مخالصة نهائية وإخلاء طرف</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            لم يتم تحديد سجل مخالصة للعرض أو الطباعة.
          </DialogDescription>
          <div className="flex justify-end pt-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              إغلاق
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const ext = settlement as SettlementWithOptionalExtras;
  const currencyLabel = resolveCurrencyLabel(currency);
  const resolvedCompanyNameAr = companyNameAr?.trim() || "المنشأة";
  const referenceNumber = resolveReferenceNumber(ext);
  const employeeCode = ext.employeeNo?.trim() || ext.employeeId;
  const separationReason = resolveSeparationReason(ext);
  const serviceDurationLabel = formatServiceDurationAr(
    settlement.serviceYears,
    settlement.serviceMonths,
  );
  const statusMeta = SETTLEMENT_STATUS_META[settlement.status] ?? SETTLEMENT_STATUS_META.draft;

  const issuanceDate = new Date(ext.issuedAt || Date.now()).toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const eosbAmount = Number(settlement.eosbAmount || 0);
  const leavePayoutDays = Number(settlement.leaveBalancePayoutDays || 0);
  const leavePayoutAmount = Number(settlement.leaveBalancePayoutAmount || 0);
  const pendingSalaryAmount =
    Number(settlement.pendingSalaryAmount || 0) + Number(ext.otherEntitlements || 0);
  const loanDeductionAmount = Number(
    settlement.loanDeductionAmount ?? ext.loansDeduction ?? 0,
  );
  const otherDeductionsAmount = Number(ext.otherDeductions || 0);
  const totalEntitlements = eosbAmount + leavePayoutAmount + pendingSalaryAmount;
  const totalDeductions = loanDeductionAmount + otherDeductionsAmount;
  const netSettlementAmount = Number(settlement.netSettlementAmount || 0);

  const isDraftOrIncompleteClearance =
    settlement.status === "draft" || !settlement.assetClearanceComplete;

  const handlePrint = () => {
    const sheetNode = sheetRef.current;
    if (!sheetNode) {
      window.print();
      return;
    }

    const printWindow = window.open("", "_blank", "width=900,height=1150");
    if (!printWindow) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة أو حفظ ملف PDF");
      return;
    }

    try {
      renderPrintDocument(printWindow.document, {
        title: buildPrintTitle(
          "مخالصة نهائية وإخلاء طرف",
          settlement.employeeName,
          referenceNumber,
        ),
        css: SETTLEMENT_PRINT_CSS,
        body: sheetNode,
      });

      printWindow.focus();
      window.setTimeout(() => {
        try {
          printWindow.print();
        } catch {
          toast.error("تعذر فتح نافذة الطباعة التلقائية، يمكنك الطباعة مباشرة من النافذة المفتوحة.");
        }
      }, 250);
    } catch {
      printWindow.close();
      toast.error("تعذر تجهيز مستند المخالصة للطباعة.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="max-w-3xl max-h-[92vh] overflow-y-auto p-0 border-0 bg-slate-100 dark:bg-slate-900 rounded-3xl shadow-2xl"
      >
        {/* Sticky Modal Action Bar (Excluded from Print Popup) */}
        <div className="sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-card border-b border-border/80 shadow-xs">
          <div className="flex items-center gap-2.5 pe-6">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-sm font-black text-foreground leading-snug">
                مخالصة نهائية وإخلاء طرف — نظام العمل السعودي (مواد 84–88)
              </DialogTitle>
              <DialogDescription className="text-[11px] text-muted-foreground font-medium mt-0.5">
                الموظف: {settlement.employeeName} • المرجع:{" "}
                <span className="font-mono">{referenceNumber}</span>
              </DialogDescription>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={handlePrint}
              className="h-8 rounded-full px-4 text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة / حفظ PDF
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-8 rounded-full px-3.5 text-xs font-bold gap-1.5 border-border/80"
            >
              <X className="h-3.5 w-3.5" />
              إغلاق
            </Button>
          </div>
        </div>

        {/* Printable A4 Document Sheet */}
        <div className="p-4 sm:p-6">
          <div
            ref={sheetRef}
            id="printable-settlement-clearance-sheet"
            className="scl-sheet mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-slate-900 shadow-xl space-y-5 text-xs leading-relaxed"
          >
            {/* Official Corporate Letterhead */}
            <header className="scl-header flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div className="scl-brand flex items-center gap-3">
                <div className="scl-logo shrink-0">
                  <AppLogo variant="mark" height={40} />
                </div>
                <div className="space-y-0.5">
                  <h1 className="scl-company-ar text-sm sm:text-base font-black text-slate-900">
                    {resolvedCompanyNameAr}
                  </h1>
                  {companyNameEn && (
                    <p
                      dir="ltr"
                      className="scl-company-en text-[11px] font-semibold text-slate-500 text-right"
                    >
                      {companyNameEn}
                    </p>
                  )}
                  <p className="scl-cr text-[10.5px] font-medium text-slate-600 flex items-center gap-1.5 flex-wrap">
                    <span>Focus HRMS • MadarX ERP</span>
                    {crNumber && (
                      <>
                        <span>•</span>
                        <span>
                          سجل تجاري: <strong className="scl-mono font-mono">{crNumber}</strong>
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="scl-meta text-left shrink-0 space-y-1 text-[11px]">
                <p className="scl-meta-ref font-mono font-bold text-slate-900">
                  المرجع: {referenceNumber}
                </p>
                <p className="scl-meta-date text-slate-600">تاريخ الإصدار: {issuanceDate}</p>
              </div>
            </header>

            {/* Formal Title Banner */}
            <div className="scl-title-banner text-center py-3 px-4 border-y-2 border-slate-900 bg-slate-50">
              <h2 className="scl-title-main text-sm sm:text-base font-black text-slate-900 tracking-wide">
                مخالصة نهائية وإخلاء طرف
              </h2>
              <p className="scl-title-sub text-[11px] font-semibold text-slate-600 mt-0.5">
                وفق أحكام نظام العمل السعودي (المواد 84 – 88 والمادة 111)
              </p>
            </div>

            {/* Draft / Pending Clearance Notice */}
            {isDraftOrIncompleteClearance && (
              <div
                role="status"
                className="scl-warning flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11px] font-bold text-amber-800"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <span>
                  {settlement.status === "draft"
                    ? "تنبيه: هذه الوثيقة بصيغة مسودة أولية قيد المراجعة ولا تُعد إبراء ذمة نهائياً قبل اعتمادها وتوقيعها رسمياً."
                    : "تنبيه: لم يكتمل تأكيد إخلاء العهد والأصول في النظام بعد؛ يُرجى استكمال تسليم العهد قبل الاعتماد النهائي للصرف."}
                </span>
              </div>
            )}

            {/* Status & Compliance Indicators */}
            <div className="scl-badges flex flex-wrap items-center gap-2">
              <span
                className={`scl-badge ${statusMeta.printTone} inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${statusMeta.toneClass}`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                حالة المخالصة: {statusMeta.labelAr}
              </span>

              <span
                className={`scl-badge ${settlement.assetClearanceComplete ? "status-emerald" : "status-amber"} inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
                  settlement.assetClearanceComplete
                    ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                    : "bg-amber-50 text-amber-800 border-amber-300"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                إخلاء العهد والأصول:{" "}
                {settlement.assetClearanceComplete ? "مكتمل ومطابق" : "قيد الاستكمال"}
              </span>

              <span
                className={`scl-badge ${settlement.noticePeriodServed ? "status-emerald" : "status-amber"} inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
                  settlement.noticePeriodServed
                    ? "bg-slate-50 text-slate-800 border-slate-300"
                    : "bg-amber-50 text-amber-800 border-amber-300"
                }`}
              >
                فترة الإشعار: {settlement.noticePeriodServed ? "مُستوفاة" : "غير مُستوفاة"}
              </span>
            </div>

            {/* Section 1: Employee Identity & Service Duration Grid */}
            <section>
              <h3 className="scl-section-title text-xs font-black text-slate-900 mb-2 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-700" />
                أولاً: بيانات الموظف ومدة الخدمة
              </h3>
              <div className="scl-grid grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-slate-300 bg-slate-50/80 p-3.5">
                <div className="scl-field">
                  <span className="scl-field-label block text-[10px] font-semibold text-slate-500">
                    اسم الموظف
                  </span>
                  <span className="scl-field-value font-bold text-slate-900">
                    {settlement.employeeName}
                  </span>
                </div>

                <div className="scl-field">
                  <span className="scl-field-label block text-[10px] font-semibold text-slate-500">
                    الرقم الوظيفي
                  </span>
                  <span className="scl-field-value scl-mono font-mono font-bold text-slate-900">
                    {employeeCode}
                  </span>
                </div>

                <div className="scl-field">
                  <span className="scl-field-label block text-[10px] font-semibold text-slate-500">
                    تاريخ آخر يوم عمل
                  </span>
                  <span className="scl-field-value scl-mono font-mono font-bold text-slate-900">
                    {settlement.terminationDate}
                  </span>
                </div>

                <div className="scl-field">
                  <span className="scl-field-label block text-[10px] font-semibold text-slate-500">
                    مدة / سنوات الخدمة المحتسبة
                  </span>
                  <span className="scl-field-value font-bold text-slate-900">
                    {serviceDurationLabel}
                  </span>
                </div>

                <div className="scl-field scl-field-span sm:col-span-2">
                  <span className="scl-field-label block text-[10px] font-semibold text-slate-500">
                    سبب انتهاء الخدمة
                  </span>
                  <span className="scl-field-value font-bold text-slate-900">
                    {separationReason}
                  </span>
                </div>
              </div>
            </section>

            {/* Section 2: Itemized Financial Breakdown Table */}
            <section>
              <h3 className="scl-section-title text-xs font-black text-slate-900 mb-2">
                ثانياً: بيان تسوية المستحقات والاستقطاعات المالية
              </h3>

              <div className="overflow-x-auto">
                <table className="scl-table w-full border-collapse border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900 font-bold">
                      <th className="border border-slate-300 px-3 py-2 text-right">البند المالي</th>
                      <th className="border border-slate-300 px-3 py-2 text-right">البيان والتفاصيل</th>
                      <th className="scl-col-amount border border-slate-300 px-3 py-2 text-left">
                        المبلغ ({currencyLabel})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="scl-row-positive">
                      <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                        مكافأة نهاية الخدمة (EOSB)
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-slate-600">
                        احتساب نظامي عن مدة خدمة ({serviceDurationLabel}) وفق المواد 84–85
                      </td>
                      <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-emerald-700 whitespace-nowrap">
                        + {formatAmount(eosbAmount)} {currencyLabel}
                      </td>
                    </tr>

                    <tr className="scl-row-positive">
                      <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                        تعويض رصيد الإجازات المتبقي
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-slate-600">
                        بدل نقدي عن رصيد إجازات مستحقة غير مستنفدة ({leavePayoutDays} يوم)
                      </td>
                      <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-emerald-700 whitespace-nowrap">
                        + {formatAmount(leavePayoutAmount)} {currencyLabel}
                      </td>
                    </tr>

                    <tr className="scl-row-positive">
                      <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                        مستحقات أخرى / راتب الفترة الأخيرة
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-slate-600">
                        {pendingSalaryAmount > 0
                          ? "أجر أيام العمل المستحقة حتى آخر يوم عمل وأي بدلات قائمة"
                          : "لا توجد مستحقات إضافية معلقة"}
                      </td>
                      <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {pendingSalaryAmount > 0
                          ? `+ ${formatAmount(pendingSalaryAmount)} ${currencyLabel}`
                          : `0.00 ${currencyLabel}`}
                      </td>
                    </tr>

                    <tr className="scl-row-subtotal bg-slate-50 font-bold">
                      <td colSpan={2} className="border border-slate-300 px-3 py-2 text-slate-800">
                        إجمالي المستحقات النظامية
                      </td>
                      <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatAmount(totalEntitlements)} {currencyLabel}
                      </td>
                    </tr>

                    <tr className="scl-row-deduction">
                      <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                        (-) استقطاعات وسلف متبقية
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-slate-600">
                        {loanDeductionAmount > 0
                          ? "تسوية أرصدة السلف والعهد النقدية القائمة بذمة الموظف"
                          : "لا توجد سلف متبقية"}
                      </td>
                      <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-red-700 whitespace-nowrap">
                        {loanDeductionAmount > 0
                          ? `- ${formatAmount(loanDeductionAmount)} ${currencyLabel}`
                          : `0.00 ${currencyLabel}`}
                      </td>
                    </tr>

                    {otherDeductionsAmount > 0 && (
                      <tr className="scl-row-deduction">
                        <td className="border border-slate-300 px-3 py-2 font-bold text-slate-900">
                          (-) استقطاعات أخرى
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-slate-600">
                          حسومات نظامية أو التزامات مالية أخرى معتمدة
                        </td>
                        <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-red-700 whitespace-nowrap">
                          - {formatAmount(otherDeductionsAmount)} {currencyLabel}
                        </td>
                      </tr>
                    )}

                    {totalDeductions > 0 && (
                      <tr className="scl-row-subtotal bg-slate-50 font-bold">
                        <td colSpan={2} className="border border-slate-300 px-3 py-2 text-slate-800">
                          إجمالي الاستقطاعات
                        </td>
                        <td className="scl-col-amount border border-slate-300 px-3 py-2 text-left font-mono font-bold text-red-700 whitespace-nowrap">
                          - {formatAmount(totalDeductions)} {currencyLabel}
                        </td>
                      </tr>
                    )}

                    <tr className="scl-row-total bg-slate-900 text-white">
                      <td
                        colSpan={2}
                        className="border border-slate-900 px-3 py-3 text-sm font-black"
                      >
                        صافي المخالصة النهائية المستحق
                      </td>
                      <td className="scl-col-amount border border-slate-900 px-3 py-3 text-left font-mono text-sm font-black whitespace-nowrap">
                        {formatAmount(netSettlementAmount)} {currencyLabel}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 3: Official Legal Clearance Statement */}
            <section className="scl-legal rounded-xl border border-slate-300 border-r-4 border-r-slate-900 bg-slate-50 p-4 text-justify text-[11.5px] leading-7 text-slate-800">
              <h3 className="scl-legal-heading text-xs font-black text-slate-900 mb-1">
                ثالثاً: إقرار المخالصة النهائية وإبراء الذمة وإخلاء الطرف
              </h3>
              <p>
                أقر أنا الموظف الموضحة بياناتي أعلاه / <strong>{settlement.employeeName}</strong>{" "}
                (الرقم الوظيفي: <span className="scl-mono font-mono font-bold">{employeeCode}</span>)
                بأنني قد اطّلعت على كافة بنود هذه المخالصة النهائية المحتسبة وفق أحكام نظام العمل
                السعودي (المواد 84–88 والمادة 111)، وأوافق على صافي المبلغ المستحق البالغ{" "}
                <strong className="scl-mono font-mono">
                  ({formatAmount(netSettlementAmount)} {currencyLabel})
                </strong>{" "}
                كاملَ مستحقاتي المالية والنظامية والتعاقدية عن كامل مدة خدمتي لدى{" "}
                <strong>{resolvedCompanyNameAr}</strong> حتى تاريخ{" "}
                <span className="scl-mono font-mono font-bold">{settlement.terminationDate}</span>.
                وباستلام هذا المبلغ وإخلاء طرفي من كافة العهد والأصول والمستندات، تبرأ ذمة الطرفين
                إبراءً شاملاً ونهائياً مانعاً للجهالة، وليس لي أي مطالبات مالية أو عمالية حالية أو
                مستقبلية تجاه المنشأة.
              </p>
            </section>

            {/* Section 4: Three Formal Signature Blocks */}
            <section className="scl-signatures grid grid-cols-1 sm:grid-cols-3 gap-3 border-t-2 border-slate-900 pt-5 mt-4">
              <div className="scl-sig-box flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-3 text-center min-h-[118px]">
                <div>
                  <p className="scl-sig-role text-xs font-black text-slate-900">
                    الموظف (المُقِر بما فيه)
                  </p>
                  <p className="scl-sig-name text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
                    {settlement.employeeName}
                  </p>
                </div>
                <div>
                  <div className="scl-sig-line h-7 border-b border-dashed border-slate-400 mx-2 mb-1.5" />
                  <p className="scl-sig-date text-[10px] text-slate-500">التوقيع / التاريخ</p>
                </div>
              </div>

              <div className="scl-sig-box flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-3 text-center min-h-[118px]">
                <div>
                  <p className="scl-sig-role text-xs font-black text-slate-900">
                    مدير الموارد البشرية
                  </p>
                  <p className="scl-sig-name text-[11px] font-semibold text-slate-600 mt-0.5">
                    إدارة شؤون الموظفين والمخالصات
                  </p>
                </div>
                <div>
                  <div className="scl-sig-line h-7 border-b border-dashed border-slate-400 mx-2 mb-1.5" />
                  <p className="scl-sig-date text-[10px] text-slate-500">التوقيع والختم الرسمي</p>
                </div>
              </div>

              <div className="scl-sig-box flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-3 text-center min-h-[118px]">
                <div>
                  <p className="scl-sig-role text-xs font-black text-slate-900">
                    المدير المالي / الاعتماد النهائي
                  </p>
                  <p className="scl-sig-name text-[11px] font-semibold text-slate-600 mt-0.5">
                    المراجعة المالية وتعميد الصرف
                  </p>
                </div>
                <div>
                  <div className="scl-sig-line h-7 border-b border-dashed border-slate-400 mx-2 mb-1.5" />
                  <p className="scl-sig-date text-[10px] text-slate-500">الاعتماد / التاريخ</p>
                </div>
              </div>
            </section>

            {/* Electronic Verification Footer */}
            <footer className="scl-footer flex items-center justify-between border-t border-slate-200 pt-3 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                وثيقة صادرة إلكترونياً عبر نظام Focus HRMS — MadarX ERP
              </span>
              <span className="scl-mono font-mono">
                {referenceNumber} • {issuanceDate}
              </span>
            </footer>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SettlementClearanceLetterModal;
