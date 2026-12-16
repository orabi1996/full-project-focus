import React, { useCallback, useEffect, useState } from "react";
import {
  Banknote,
  RefreshCw,
  Send,
  ListChecks,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { listPayrollReconciliationServer } from "../../lib/business/reconciliation.functions";
import {
  disburseRunPaymentsServer,
  listRunPaymentsServer,
  prepareRunPaymentsServer,
} from "../../lib/business/payments.functions";

export type PayrollTabKey = "runs" | "salaryFiles" | "payments" | "bank";

export interface PayrollPaymentsPanelProps {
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

interface PaymentRow {
  id: string;
  employeeName: string;
  employeeNo: string;
  netAmount: number;
  iban: string | null;
  bankName: string | null;
  status: string;
  batchNo: string | null;
  reference: string | null;
  paidAt: string | null;
  failureReason: string | null;
}

interface AccountRow {
  id: string;
  bankName: string;
  accountName: string;
  iban: string;
  balance: number;
  isPrimary: boolean;
}

const money = (value: number) => `${Math.round(value).toLocaleString("ar-EG")} ر.س`;

export const PayrollPaymentsPanel: React.FC<PayrollPaymentsPanelProps> = ({
  initialRunId,
  activeRunLabel,
  activeRunStatus,
  onNavigateTab,
  onOpenBankWps,
}) => {
  const [runs, setRuns] = useState<{ runId: string; label: string; status: string }[]>([]);
  const [runId, setRunId] = useState<string | undefined>(initialRunId);
  const selectedRun = runs.find((run) => run.runId === runId);
  const period = selectedRun?.label ?? activeRunLabel;
  const runStatus = selectedRun?.status ?? activeRunStatus;
  const statusMeta = getRunStatusMeta(runStatus);
  const isRunReadyForPayment =
    !runStatus ||
    runStatus === "approved" ||
    runStatus === "locked" ||
    runStatus === "confirmed_locked" ||
    runStatus === "paid";
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accountId, setAccountId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bankReference, setBankReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => { setBankReference(""); setConfirmed(false); }, [runId, accountId]);
  useEffect(() => {
    if (initialRunId) setRunId(initialRunId);
  }, [initialRunId]);

  // Real payroll runs from the database (never local mock ids).
  useEffect(() => {
    void (async () => {
      try {
        const result: any = await listPayrollReconciliationServer();
        setRuns(result.months.map((m: any) => ({ runId: m.runId, label: m.label, status: m.status })));
        setRunId((previous) => previous ?? result.months[0]?.runId);
      } catch (error: any) {
        toast.error(error?.message ?? "تعذر قراءة المسيّرات");
      }
    })();
  }, []);

  const load = useCallback(async () => {
    if (!runId) {
      setPayments([]);
      return;
    }
    setLoading(true);
    try {
      const result: any = await listRunPaymentsServer({ data: { runId } });
      setPayments(result.payments as PaymentRow[]);
      setAccounts(result.accounts as AccountRow[]);
      setAccountId(
        (previous) =>
          previous || result.accounts.find((a: AccountRow) => a.isPrimary)?.id || result.accounts[0]?.id || "",
      );
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر قراءة الدفعات");
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePrepare = async () => {
    if (!runId) return;
    setBusy(true);
    try {
      const result: any = await prepareRunPaymentsServer({ data: { runId } });
      toast.success(
        `تم تجهيز ${result.prepared} دفعة بإجمالي ${money(result.totalNet)}${result.missingIban ? ` — ${result.missingIban} موظف بدون آيبان` : ""}`,
      );
      await load();
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر تجهيز الدفعات");
    } finally {
      setBusy(false);
    }
  };

  const handleDisburse = async () => {
    if (busy || !confirmed || !bankReference.trim()) return;
    if (!runId || !accountId) {
      toast.error("اختر حساب المنشأة البنكي");
      return;
    }
    setBusy(true);
    try {
      const result: any = await disburseRunPaymentsServer({ data: { runId, bankAccountId: accountId, bankReference, confirmed } });
      toast.success(
        `تم تسجيل تأكيد ${result.paid} دفعة بإجمالي ${money(result.totalPaid)} — دفعة ${result.batchNo}`,
      );
      setConfirmed(false);
      setBankReference("");
      if (result.failed) toast.warning(`${result.failed} دفعة فشلت لعدم وجود آيبان`);
      await load();
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر صرف الرواتب");
    } finally {
      setBusy(false);
    }
  };

  const totalPending = payments
    .filter((p) => p.status !== "paid")
    .reduce((sum, p) => sum + p.netAmount, 0);
  const totalPaid = payments
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.netAmount, 0);
  const account = accounts.find((a) => a.id === accountId);

  if (!runId) {
    return (
      <div
        dir="rtl"
        className="rounded-2xl border border-border/60 bg-card p-8 text-center flex flex-col items-center justify-center gap-3"
      >
        <p className="text-sm text-muted-foreground">
          لا يوجد مسيّر رواتب محتسب بعد — شغّل المسيّر أو نفّذ التسوية الشهرية أولًا.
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
    );
  }

  return (
    <div className="space-y-4">
      <div
        data-testid="payroll-stage-context-bar"
        dir="rtl"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="default" className="rounded-full font-bold px-2.5 py-0.5">
            المرحلة 5/5: اعتماد الدفع والصرف
          </Badge>
          <span className="font-bold text-foreground">
            مسير {period ?? "الشهر الحالي"}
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
            {onOpenBankWps && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenBankWps}
                className="rounded-xl text-xs font-bold gap-1.5 border-primary/30 text-primary hover:bg-primary/10 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                تصدير ملف البنك WPS
              </Button>
            )}
            {onNavigateTab && (
              <Button
                type="button"
                size="sm"
                onClick={() => onNavigateTab("bank")}
                className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
              >
                الانتقال للتحويل البنكي
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-primary" />
            <div>
              <h3 className="font-bold text-sm">دفع رواتب {period ?? "الشهر الحالي"}</h3>
              <p className="text-xs text-muted-foreground">
                تسجيل تحويل نُفّذ خارج النظام وتحديث الرصيد الدفتري؛ لا يرسل النظام أموالًا إلى البنك.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={runId}
              onChange={(e) => setRunId(e.target.value)}
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-bold"
            >
              {runs.map((run) => (
                <option key={run.runId} value={run.runId}>
                  مسيّر {run.label}
                </option>
              ))}
            </select>
            <Button size="sm" variant="outline" disabled={busy} onClick={handlePrepare} className="rounded-xl gap-1.5">
              <ListChecks className="h-4 w-4" /> تجهيز الدفعات
            </Button>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs"
            >
              {accounts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.bankName} — {money(item.balance)}
                </option>
              ))}
            </select>
            <label className="flex flex-col gap-1 text-xs font-bold">
              مرجع تنفيذ البنك
              <input value={bankReference} onChange={(e) => setBankReference(e.target.value)} maxLength={120}
                className="rounded-xl border border-border bg-background px-3 py-2" disabled={busy} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} disabled={busy} />
              أؤكد تنفيذ جميع دفعات هذا المسيّر لدى البنك ومطابقة الإجمالي
            </label>
            <Button size="sm" disabled={busy || !payments.length || !confirmed || !bankReference.trim()} onClick={handleDisburse} className="rounded-xl gap-1.5 font-bold">
              <Send className="h-4 w-4" /> تسجيل تأكيد التحويل
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                exportToCSV(
                  `payroll-payments-${period ?? runId}`,
                  payments.map((p) => ({
                    employee_no: p.employeeNo,
                    employee: p.employeeName,
                    net_amount: p.netAmount,
                    iban: p.iban ?? "",
                    bank: p.bankName ?? "",
                    status: p.status,
                    reference: p.reference ?? "",
                  })),
                )
              }
            >
              تصدير
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Stat label="عدد الدفعات" value={String(payments.length)} />
          <Stat label="إجمالي معلق" value={money(totalPending)} />
          <Stat label="إجمالي مدفوع" value={money(totalPaid)} />
          <Stat label="الرصيد الدفتري للمنشأة" value={account ? money(account.balance) : "—"} />
        </div>

        {account && totalPending > account.balance && (
          <div className="flex items-center gap-2 rounded-xl bg-destructive/10 text-destructive px-3 py-2 text-xs font-bold">
            <AlertTriangle className="h-4 w-4" /> رصيد الحساب لا يغطي إجمالي الدفعات المعلقة.
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr>
              <th className="p-3 text-start">الموظف</th>
              <th className="p-3 text-start">الصافي</th>
              <th className="p-3 text-start">الآيبان</th>
              <th className="p-3 text-start">البنك</th>
              <th className="p-3 text-start">الحالة</th>
              <th className="p-3 text-start">المرجع</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id} className="border-t border-border/40">
                <td className="p-3 font-bold">
                  {payment.employeeName}
                  <span className="block text-[10px] text-muted-foreground">{payment.employeeNo}</span>
                </td>
                <td className="p-3 font-bold">{money(payment.netAmount)}</td>
                <td className="p-3 font-mono text-[10px]">{payment.iban ?? "—"}</td>
                <td className="p-3">{payment.bankName ?? "—"}</td>
                <td className="p-3">
                  <Badge
                    variant={
                      payment.status === "paid"
                        ? "default"
                        : payment.status === "failed"
                          ? "destructive"
                          : "secondary"
                    }
                    className="text-[10px]"
                  >
                    {payment.status === "paid" ? "مدفوعة" : payment.status === "failed" ? "فشلت" : "معلقة"}
                  </Badge>
                  {payment.failureReason && (
                    <span className="block text-[10px] text-destructive mt-1">{payment.failureReason}</span>
                  )}
                </td>
                <td className="p-3 font-mono text-[10px] text-muted-foreground">{payment.reference ?? "—"}</td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <span>لا توجد دفعات — اضغط «تجهيز الدفعات».</span>
                    {!isRunReadyForPayment && onNavigateTab && (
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
    </div>
  );
};

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-border/50 bg-muted/20 p-3">
    <p className="text-[10px] text-muted-foreground font-bold">{label}</p>
    <p className="text-sm font-bold mt-1">{value}</p>
  </div>
);
