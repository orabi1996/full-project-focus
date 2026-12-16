import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload,
  FileSpreadsheet,
  RefreshCw,
  Download,
  BadgeCheck,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { listPayrollReconciliationServer } from "../../lib/business/reconciliation.functions";
import {
  listSalaryProfilesServer,
  upsertSalaryProfilesServer,
  type SalaryProfileRowInput,
} from "../../lib/business/salary.functions";

export type PayrollTabKey = "runs" | "salaryFiles" | "payments" | "bank";

export interface SalaryFilesPanelProps {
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

interface SalaryRow {
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  effectiveFrom: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  gosiRegistered: boolean;
}

const money = (value: number) => `${Math.round(value).toLocaleString("ar-EG")} ر.س`;

/** Parses an uploaded salary CSV (header row required). */
function parseCsv(text: string): SalaryProfileRowInput[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
  if (lines.length < 2) throw new Error("الملف لا يحتوي على بيانات");

  const header = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
  const index = (...names: string[]) => header.findIndex((h) => names.includes(h));

  const cEmp = index("employee_no", "الرقم الوظيفي", "employee");
  const cDate = index("effective_from", "تاريخ السريان", "date");
  const cBasic = index("basic_salary", "الاساسي", "الأساسي", "basic");
  const cHousing = index("housing_allowance", "السكن", "housing");
  const cTransport = index("transport_allowance", "النقل", "transport");
  const cOther = index("other_allowances", "بدلات اخرى", "بدلات أخرى", "other");
  const cGosi = index("gosi_registered", "التأمينات", "gosi");

  if (cEmp < 0 || cBasic < 0) {
    throw new Error("الملف يجب أن يحتوي على عمودي employee_no و basic_salary");
  }

  const num = (value?: string) => {
    const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((cell) => cell.trim());
    return {
      employeeRef: cells[cEmp] ?? "",
      effectiveFrom:
        cDate >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(cells[cDate] ?? "")
          ? cells[cDate]!
          : new Date().toISOString().slice(0, 8) + "01",
      basicSalary: num(cells[cBasic]),
      housingAllowance: cHousing >= 0 ? num(cells[cHousing]) : 0,
      transportAllowance: cTransport >= 0 ? num(cells[cTransport]) : 0,
      otherAllowances: cOther >= 0 ? num(cells[cOther]) : 0,
      gosiRegistered: cGosi >= 0 ? !/^(0|no|false|لا)$/i.test(cells[cGosi] ?? "") : true,
    };
  });
}

export const SalaryFilesPanel: React.FC<SalaryFilesPanelProps> = ({
  initialRunId,
  activeRunLabel,
  activeRunStatus,
  onNavigateTab,
  onOpenBankWps,
}) => {
  const [rows, setRows] = useState<SalaryRow[]>([]);
  const [activeRun, setActiveRun] = useState<{
    runId: string;
    label: string;
    status: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listSalaryProfilesServer();
      setRows(data as SalaryRow[]);
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر قراءة ملفات الرواتب");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const result = await listPayrollReconciliationServer();
        if (cancelled) return;
        const months = Array.isArray(result?.months) ? result.months : [];
        const matched =
          (initialRunId ? months.find((m) => m.runId === initialRunId) : null) ?? months[0];
        if (matched) {
          setActiveRun({
            runId: matched.runId,
            label: matched.label,
            status: matched.status,
          });
        } else {
          setActiveRun(null);
        }
      } catch {
        // Keep panel usable in offline/demo mode without duplicate error toasts.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialRunId]);

  const resolvedRunLabel = activeRunLabel ?? activeRun?.label;
  const resolvedRunStatus = activeRunStatus ?? activeRun?.status;
  const hasActiveRun = Boolean(resolvedRunLabel || initialRunId || activeRun?.runId);
  const statusMeta = getRunStatusMeta(resolvedRunStatus);

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const parsed = parseCsv(await file.text());
      const result: any = await upsertSalaryProfilesServer({ data: { rows: parsed } });
      toast.success(
        `تم رفع ${result.imported} ملف راتب${result.skipped?.length ? ` (تم تجاهل ${result.skipped.length} صف بدون مطابقة)` : ""}`,
      );
      await load();
    } catch (error: any) {
      toast.error(error?.message ?? "تعذر رفع الملف");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const totals = rows.reduce(
    (sum, row) => ({
      basic: sum.basic + row.basicSalary,
      allowances:
        sum.allowances + row.housingAllowance + row.transportAllowance + row.otherAllowances,
    }),
    { basic: 0, allowances: 0 },
  );

  return (
    <div className="space-y-4">
      {hasActiveRun ? (
        <div
          data-testid="payroll-stage-context-bar"
          dir="rtl"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="default" className="rounded-full font-bold px-2.5 py-0.5">
              المرحلة 4/5: ملفات الرواتب وWPS
            </Badge>
            <span className="font-bold text-foreground">
              مسير {resolvedRunLabel ?? "الفترة النشطة"}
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
                  onClick={() => onNavigateTab("payments")}
                  className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  الانتقال لدفع الرواتب
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        onNavigateTab && (
          <div
            dir="rtl"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/20 px-4 py-3 text-xs"
          >
            <span className="text-muted-foreground font-medium">
              لا يوجد مسيّر رواتب محتسب بعد — يمكنك رفع ملفات الرواتب أو الانتقال لإنشاء مسير شهري.
            </span>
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
          </div>
        )
      )}

      <div className="rounded-2xl border border-border/60 bg-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <div>
              <h3 className="font-bold text-sm">ملفات رواتب الموظفين الفعلية</h3>
              <p className="text-xs text-muted-foreground">
                يعتمد المسيّر وتقرير التوزيع على هذه الملفات بدل الأجر الافتراضي.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <Button
              size="sm"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="rounded-xl font-bold gap-1.5"
            >
              <Upload className="h-4 w-4" /> رفع ملف رواتب (CSV)
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="rounded-xl gap-1.5"
              onClick={() =>
                exportToCSV("salary-file-template", [
                  {
                    employee_no: "EMP-0142",
                    effective_from: new Date().toISOString().slice(0, 8) + "01",
                    basic_salary: 18500,
                    housing_allowance: 4625,
                    transport_allowance: 1850,
                    other_allowances: 0,
                    gosi_registered: 1,
                  },
                ])
              }
            >
              <Download className="h-4 w-4" /> نموذج الملف
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Stat label="عدد ملفات الرواتب" value={String(rows.length)} />
          <Stat label="إجمالي الأساسي" value={money(totals.basic)} />
          <Stat label="إجمالي البدلات" value={money(totals.allowances)} />
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr>
              <th className="p-3 text-start">الموظف</th>
              <th className="p-3 text-start">تاريخ السريان</th>
              <th className="p-3 text-start">الأساسي</th>
              <th className="p-3 text-start">السكن</th>
              <th className="p-3 text-start">النقل</th>
              <th className="p-3 text-start">بدلات أخرى</th>
              <th className="p-3 text-start">الإجمالي</th>
              <th className="p-3 text-start">التأمينات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employeeId} className="border-t border-border/40">
                <td className="p-3 font-bold">
                  {row.employeeName}
                  <span className="block text-[10px] text-muted-foreground">{row.employeeNo}</span>
                </td>
                <td className="p-3">{row.effectiveFrom}</td>
                <td className="p-3">{money(row.basicSalary)}</td>
                <td className="p-3">{money(row.housingAllowance)}</td>
                <td className="p-3">{money(row.transportAllowance)}</td>
                <td className="p-3">{money(row.otherAllowances)}</td>
                <td className="p-3 font-bold">
                  {money(
                    row.basicSalary +
                      row.housingAllowance +
                      row.transportAllowance +
                      row.otherAllowances,
                  )}
                </td>
                <td className="p-3">
                  {row.gosiRegistered ? (
                    <Badge className="text-[10px] gap-1">
                      <BadgeCheck className="h-3 w-3" /> مسجّل
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px]">
                      غير مسجّل
                    </Badge>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <span>لا توجد ملفات رواتب مرفوعة بعد</span>
                    {!hasActiveRun && onNavigateTab && (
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
