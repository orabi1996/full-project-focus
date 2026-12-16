import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Banknote,
  Building2,
  Download,
  FileText,
  Landmark,
  RefreshCw,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { openArabicReportPdf, reportMoney } from "../../lib/utils/arabic-report-pdf";
import { listPayrollReconciliationServer } from "../../lib/business/reconciliation.functions";
import {
  disburseRunPaymentsServer,
  getBankTransferFileServer,
  listRunPaymentsServer,
  prepareRunPaymentsServer,
} from "../../lib/business/payments.functions";

export type PayrollTabKey = "runs" | "salaryFiles" | "payments" | "bank";

export interface BankTransferPanelProps {
  initialRunId?: string;
  activeRunLabel?: string;
  activeRunStatus?: string;
  onNavigateTab?: (tab: PayrollTabKey) => void;
  onOpenBankWps?: () => void;
}

const RUN_STATUS_META: Record<string, { label: string; className: string }> = {
  paid: {
    label: "تم الصرف بنجاح",
    className: "bg-purple-500/10 text-purple-700 border-purple-200 dark:text-purple-300 dark:border-purple-800",
  },
  locked: {
    label: "مغلق ومؤكد",
    className: "bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:text-emerald-300 dark:border-emerald-800",
  },
  confirmed_locked: {
    label: "مغلق ومؤكد",
    className: "bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:text-emerald-300 dark:border-emerald-800",
  },
  approved: {
    label: "معتمد وجاهز للصرف",
    className: "bg-blue-500/10 text-blue-700 border-blue-200 dark:text-blue-300 dark:border-blue-800",
  },
  calculated: {
    label: "تم الاحتساب بنجاح",
    className: "bg-cyan-500/10 text-cyan-700 border-cyan-200 dark:text-cyan-300 dark:border-cyan-800",
  },
  under_review: {
    label: "جاهز للمراجعة",
    className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300 dark:border-amber-800",
  },
  ready_for_review: {
    label: "جاهز للمراجعة",
    className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300 dark:border-amber-800",
  },
  draft: {
    label: "مسودة عمل",
    className: "bg-amber-500/10 text-amber-700 border-amber-200 dark:text-amber-300 dark:border-amber-800",
  },
};

function getRunStatusMeta(status?: string) {
  if (!status) {
    return {
      label: "مسير نشط",
      className: "bg-primary/10 text-primary border-primary/20",
    };
  }
  return (
    RUN_STATUS_META[status] ?? {
      label: status,
      className: "bg-muted text-muted-foreground border-border",
    }
  );
}

const money = (value: number) => `${Math.round(value).toLocaleString("ar-EG")} ر.س`;

export const BankTransferPanel: React.FC<BankTransferPanelProps> = ({
  initialRunId,
  activeRunLabel,
  activeRunStatus,
  onNavigateTab,
  onOpenBankWps,
}) => {
  const [runs, setRuns] = useState<{ runId: string; label: string; status: string }[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const runId = selectedRunId || initialRunId || "";
  const [accounts, setAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState("");
  const [file, setFile] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bankReference, setBankReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => { setBankReference(""); setConfirmed(false); }, [runId, accountId]);

  const loadRuns = useCallback(async () => {
    const result: any = await listPayrollReconciliationServer();
    setRuns(
      result.months.map((m: any) => ({ runId: m.runId, label: m.label, status: m.status })),
    );
    setSelectedRunId((prev) => prev || initialRunId || result.months[0]?.runId || "");
  }, [initialRunId]);

  const loadFile = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    try {
      const [transfer, payments]: any[] = await Promise.all([
        getBankTransferFileServer({ data: { runId: id } }),
        listRunPaymentsServer({ data: { runId: id } }),
      ]);
      setFile(transfer);
      setAccounts(payments.accounts ?? []);
      setAccountId(
        (prev) =>
          prev ||
          (payments.accounts ?? []).find((a: any) => a.isPrimary)?.id ||
          (payments.accounts ?? [])[0]?.id ||
          "",
      );
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر قراءة ملف التحويل");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns().catch((error: any) => toast.error(error?.message ?? "تعذر قراءة المسيّرات"));
  }, [loadRuns]);

  useEffect(() => {
    void loadFile(runId);
  }, [runId, loadFile]);

  const selectedRun = runs.find((r) => r.runId === runId);
  const period = selectedRun?.label ?? activeRunLabel ?? "";
  const runStatus = selectedRun?.status ?? activeRunStatus;
  const statusMeta = getRunStatusMeta(runStatus);
  const rows: any[] = file?.rows ?? [];
  const paidRows = rows.filter((r) => r.status === "paid");
  const pendingRows = rows.filter((r) => r.status !== "paid");
  const account = accounts.find((a) => a.id === accountId);
  const isApprovedOrLocked =
    runStatus === "approved" ||
    runStatus === "locked" ||
    runStatus === "confirmed_locked" ||
    runStatus === "paid";

  const execute = async () => {
    if (busy || !confirmed || !bankReference.trim()) return;
    if (!isApprovedOrLocked) {
      toast.error("لا يمكن تسجيل تأكيد التحويل البنكي إلا بعد اعتماد المسيّر أو قفله رسمياً");
      return;
    }
    setBusy(true);
    try {
      const result: any = await disburseRunPaymentsServer({
        data: { runId, bankAccountId: accountId, bankReference, confirmed },
      });
      toast.success(
        result.alreadyConfirmed ? "سبق تسجيل هذا التأكيد دون خصم إضافي" : `تم تسجيل تأكيد التحويل ${result.batchNo}: ${result.paid} دفعة بقيمة ${money(result.totalPaid)}`,
      );
      setConfirmed(false);
      setBankReference("");
      await loadFile(runId);
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر تنفيذ التحويل البنكي");
    } finally {
      setBusy(false);
    }
  };

  const prepare = async () => {
    if (busy || !runId) return;
    if (!isApprovedOrLocked) {
      toast.error("لا يمكن تجهيز الدفعات إلا بعد اعتماد مسيّر الرواتب أو قفله رسمياً");
      return;
    }
    setBusy(true);
    try {
      await prepareRunPaymentsServer({ data: { runId } });
      await loadFile(runId);
      toast.success("تم تجهيز الدفعات؛ لم يتم تنفيذ تحويل بنكي");
    } catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };

  const downloadBankFile = () => {
    exportToCSV(
      `bank-transfer-${period || runId}`,
      pendingRows.map((row) => ({
        debit_iban: account?.iban ?? "",
        beneficiary_name: row.employeeName,
        beneficiary_id: row.employeeNo,
        beneficiary_iban: row.iban,
        beneficiary_bank: row.bankName,
        amount: row.amount,
        currency: "SAR",
        purpose: `PAYROLL ${period}`,
        reference: row.reference,
        status: row.status,
      })),
    );
  };

  const printAdvice = () => {
    try {
      openArabicReportPdf({
        title: `إشعار تحويل بنكي — رواتب ${period}`,
        subtitle: `الحساب المدين: ${file?.debitAccount?.iban ?? "—"} (${file?.debitAccount?.bank_name ?? ""}) — مرجع الدفعة: ${file?.batchNo ?? "—"}`,
        cards: [
          { label: "عدد التحويلات", value: String(rows.length) },
          { label: "المؤكد حسب المرجع المسجل", value: reportMoney(paidRows.reduce((s, r) => s + r.amount, 0)) },
          {
            label: "المعلّق",
            value: reportMoney(pendingRows.reduce((s, r) => s + r.amount, 0)),
          },
          { label: "رصيد الحساب بعد التحويل", value: reportMoney(account?.balance ?? 0) },
        ],
        sections: [
          {
            title: "تفاصيل التحويلات",
            columns: ["#", "المستفيد", "الرقم الوظيفي", "الآيبان", "المبلغ", "المرجع", "الحالة"],
            rows: rows.map((r, i) => [
              i + 1,
              r.employeeName,
              r.employeeNo,
              r.iban || "—",
              reportMoney(r.amount),
              r.reference || "—",
              r.status === "paid" ? "منفّذ" : r.status === "failed" ? "مرفوض" : "معلّق",
            ]),
            totals: ["", "الإجمالي", "", "", reportMoney(file?.total ?? 0), "", ""],
          },
        ],
      });
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      {runId && (
        <div
          data-testid="payroll-stage-context-bar"
          dir="rtl"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="default" className="rounded-full font-bold px-2.5 py-0.5">
              المرحلة 5/5: التحويل البنكي ومطابقة الحوالات
            </Badge>
            <span className="font-bold text-foreground">
              مسير {period || "الشهر الحالي"}
            </span>
            <Badge
              variant="outline"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.className}`}
            >
              {statusMeta.label}
            </Badge>
          </div>
          {(onNavigateTab || onOpenBankWps) && (
            <div className="flex flex-wrap items-center gap-2">
              {onNavigateTab && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigateTab("runs")}
                  className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  العودة للمسير
                </Button>
              )}
              {onNavigateTab && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onNavigateTab("payments")}
                  className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Banknote className="h-3.5 w-3.5" />
                  الانتقال لدفع الرواتب
                </Button>
              )}
              {onOpenBankWps && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onOpenBankWps}
                  className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  تصدير ملف البنك WPS
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card p-4">
        <div className="flex items-center gap-2">
          <Landmark className="size-5 text-primary" />
          <div>
            <h3 className="text-sm font-black text-foreground">تجهيز وتسجيل التحويلات البنكية</h3>
            <p className="text-xs text-muted-foreground">
              جهّز ملف الدفعات ونفّذه لدى البنك، ثم سجّل مرجع التنفيذ لتحديث الرصيد الدفتري. هذه الشاشة لا تتصل بالبنك.
            </p>
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void loadFile(runId)} disabled={loading || !runId}>
          <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {!runId ? (
        <div
          dir="rtl"
          className="rounded-2xl border border-border/60 bg-card p-8 text-center flex flex-col items-center justify-center gap-3"
        >
          <p className="text-sm text-muted-foreground">
            لا يوجد مسيّر رواتب محتسب بعد — اعتمد المسيّر أو اقفله أولاً ثم عد لتجهيز التحويلات البنكية.
          </p>
          {onNavigateTab && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab?.("runs")}
              className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border/60 bg-card p-4">
            <label className="flex flex-col gap-1 text-xs font-bold text-muted-foreground">
              المسيّر
              <select
                value={runId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm"
              >
                {runs.map((run) => (
                  <option key={run.runId} value={run.runId}>
                    {run.label} — {getRunStatusMeta(run.status).label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-muted-foreground">
              الحساب المدين (آيبان المنشأة)
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm"
              >
                {accounts.map((a: any) => (
                  <option key={a.id} value={a.id}>
                    {a.bankName} — {a.iban}
                  </option>
                ))}
              </select>
            </label>
            <div className="rounded-xl bg-muted/40 px-3 py-2 text-xs font-bold">
              <Building2 className="mb-0.5 ml-1 inline size-3.5 text-primary" />
              الرصيد الدفتري: {money(account?.balance ?? 0)}
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold">
              مرجع تنفيذ البنك
              <input value={bankReference} onChange={(e) => setBankReference(e.target.value)} maxLength={120}
                className="rounded-xl border border-border bg-background px-3 py-2" disabled={busy} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} disabled={busy} />
              أؤكد تنفيذ جميع دفعات هذا المسيّر لدى البنك ومطابقة الإجمالي
            </label>
            <Button size="sm" onClick={() => void execute()} disabled={busy || !runId || !accountId || !confirmed || !bankReference.trim()}>
              <Send className="size-4" /> تسجيل تأكيد التحويل
            </Button>
            <Button size="sm" variant="outline" onClick={() => void prepare()} disabled={busy || !runId}>تجهيز الدفعات</Button>
            <Button size="sm" variant="outline" onClick={downloadBankFile} disabled={!pendingRows.length || !account}>
              <Download className="size-4" /> ملف البنك (CSV)
            </Button>
            <Button size="sm" variant="outline" onClick={printAdvice} disabled={!rows.length}>
              <FileText className="size-4" /> إشعار تحويل PDF
            </Button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card">
            <table className="w-full text-right text-xs">
              <thead className="bg-muted/40 font-bold text-muted-foreground">
                <tr>
                  <th className="p-3">المستفيد</th>
                  <th className="p-3">الآيبان</th>
                  <th className="p-3">البنك</th>
                  <th className="p-3">المبلغ</th>
                  <th className="p-3">المرجع البنكي</th>
                  <th className="p-3">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${row.employeeNo}-${index}`} className="border-t border-border/50">
                    <td className="p-3 font-bold">
                      {row.employeeName}
                      <span className="block text-[10px] font-normal text-muted-foreground">
                        {row.employeeNo}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px]">{row.iban || "—"}</td>
                    <td className="p-3">{row.bankName || "—"}</td>
                    <td className="p-3 font-black">{money(row.amount)}</td>
                    <td className="p-3 font-mono text-[10px]">{row.reference || "—"}</td>
                    <td className="p-3">
                      <Badge
                        variant={
                          row.status === "paid"
                            ? "default"
                            : row.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {row.status === "paid" ? "منفّذ" : row.status === "failed" ? "مرفوض" : "معلّق"}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <span>لا توجد دفعات — اعتمد المسيّر ثم اضغط تجهيز الدفعات.</span>
                        {!isApprovedOrLocked && onNavigateTab && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onNavigateTab?.("runs")}
                            className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                            الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
