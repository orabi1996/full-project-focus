import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import {
  importEmployeesFromExcel,
  type EmployeeImportMode,
  type EmployeeImportResult,
} from "../../lib/business/employee-import.functions";
import {
  IMPORT_COLUMNS,
  normalizeRowKeys,
  validateImportRows,
  type ImportRowInput,
} from "../../lib/business/employee-import-rules";

export function EmployeeExcelImport() {
  const importFn = useServerFn(importEmployeesFromExcel);
  const [mode, setMode] = useState<EmployeeImportMode>("insert");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRowInput[]>([]);
  const [busy, setBusy] = useState(false);
  const [exportingFailed, setExportingFailed] = useState(false);
  const [result, setResult] = useState<EmployeeImportResult | null>(null);
  const [parseError, setParseError] = useState("");

  const preview = useMemo(() => validateImportRows(rows), [rows]);

  // Active list of failed rows: server errors after submit, or client validation errors before submit
  const activeErrors = result ? result.errors : preview.errors;

  async function downloadTemplate() {
    const XLSX = await import("xlsx");
    const headers = IMPORT_COLUMNS.map((c) => (c.required ? `${c.ar} *` : c.ar));
    const sample = [
      "MX-900001",
      "محمد أحمد العتيبي",
      "محاسب",
      "المالية",
      "m.otaibi@example.com",
      "0551234567",
      "1012345678",
      "سعودي",
      "ذكر",
      "1990-05-14",
      "2026-01-01",
      "غير محدد",
      8000,
      10800,
      "SA0380000000608010167519",
      "مصرف الراجحي",
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, sample]);
    ws["!cols"] = headers.map(() => ({ wch: 20 }));
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] } as any;
    XLSX.utils.book_append_sheet(wb, ws, "الموظفين");
    XLSX.writeFile(wb, "نموذج_استيراد_الموظفين.xlsx");
  }

  async function exportFailedRows() {
    if (activeErrors.length === 0) return;
    setExportingFailed(true);
    try {
      const XLSX = await import("xlsx");
      const headers = [
        ...IMPORT_COLUMNS.map((c) => (c.required ? `${c.ar} *` : c.ar)),
        "رقم الصف",
        "سبب الرفض",
      ];

      const dataRows = activeErrors.map((err) => {
        const rawRow = err.row >= 2 ? rows[err.row - 2] : undefined;
        const colValues = IMPORT_COLUMNS.map((col) => {
          const val = rawRow?.[col.key];
          if (val instanceof Date && !isNaN(val.getTime())) {
            return val.toISOString().slice(0, 10);
          }
          return val ?? "";
        });
        return [...colValues, err.row > 0 ? err.row : "—", err.message];
      });

      const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
      ws["!cols"] = [
        ...IMPORT_COLUMNS.map(() => ({ wch: 20 })),
        { wch: 12 },
        { wch: 48 },
      ];
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as any;
      XLSX.utils.book_append_sheet(wb, ws, "الصفوف المرفوضة");
      XLSX.writeFile(wb, "الصفوف_المرفوضة_استيراد_الموظفين.xlsx");
    } finally {
      setExportingFailed(false);
    }
  }

  async function onFile(file: File) {
    setResult(null);
    setParseError("");
    setFileName(file.name);
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const mapped = json
        .map(normalizeRowKeys)
        .filter((r) => Object.values(r).some((v) => String(v).trim() !== ""));
      if (!mapped.length) setParseError("لم يتم العثور على بيانات. استخدم النموذج الجاهز.");
      setRows(mapped);
    } catch {
      setParseError("تعذر قراءة الملف. تأكد أنه ملف إكسل (xlsx أو xls أو csv).");
      setRows([]);
    }
  }

  async function submit() {
    setBusy(true);
    try {
      const res = await importFn({ data: { rows, mode } });
      setResult(res);
    } catch (e: any) {
      setResult({
        mode,
        inserted: 0,
        updated: 0,
        failed: rows.length,
        errors: [{ row: 0, message: e?.message ?? "تعذر الاستيراد" }],
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6" dir="rtl" data-testid="employee-excel-import">
      <div>
        <h1 className="text-2xl font-black text-foreground">تحديث البيانات</h1>
        <p className="text-sm text-muted-foreground mt-1">
          إضافة أو تحديث بيانات الموظفين دفعة واحدة من ملف إكسل مع تصدير الصفوف المرفوضة لتصحيحها وإعادة رفعها.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. حمّل النموذج واختر وضع الاستيراد</CardTitle>
          <CardDescription>
            الأعمدة المعلّمة بـ * مطلوبة. يتم ربط القسم بالاسم إن وُجد في النظام.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button variant="outline" onClick={downloadTemplate} className="gap-2">
            <Download className="h-4 w-4" /> تحميل نموذج الإكسل
          </Button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2" role="radiogroup" aria-label="وضع استيراد البيانات">
            <button
              type="button"
              role="radio"
              aria-checked={mode === "insert"}
              data-testid="import-mode-insert"
              onClick={() => {
                setMode("insert");
                setResult(null);
              }}
              className={`text-start rounded-xl border p-4 transition-all cursor-pointer ${
                mode === "insert"
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "border-border hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                <UserPlus className="h-4 w-4 text-primary shrink-0" />
                إضافة موظفين جدد فقط (Insert)
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                يُنشئ سجلات الموظفين الجدد فقط ويرفض أي رقم وظيفي أو رقم هوية/إقامة مسجل مسبقاً.
              </p>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={mode === "upsert"}
              data-testid="import-mode-upsert"
              onClick={() => {
                setMode("upsert");
                setResult(null);
              }}
              className={`text-start rounded-xl border p-4 transition-all cursor-pointer ${
                mode === "upsert"
                  ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                  : "border-border hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                <RefreshCw className="h-4 w-4 text-primary shrink-0" />
                تحديث وإضافة (Bulk Upsert)
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                يطابق الموظفين الحاليين بالرقم الوظيفي أو رقم الهوية/الإقامة لتحديث بياناتهم بأمان، ويضيف السجلات الجديدة تلقائياً.
              </p>
            </button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. ارفع الملف</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border rounded-xl p-8 cursor-pointer hover:bg-muted/50">
            <Upload className="h-8 w-8 text-primary" />
            <span className="text-sm font-bold">{fileName || "اختر ملف إكسل"}</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              aria-label="ملف الإكسل"
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
          </label>
          {parseError && <p className="text-sm text-destructive">{parseError}</p>}

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 text-sm">
                  <span>
                    إجمالي الصفوف: <b>{rows.length}</b>
                  </span>
                  <span className="text-primary">
                    صالحة: <b>{preview.valid.length}</b>
                  </span>
                  <span className="text-destructive">
                    بها أخطاء: <b>{preview.errors.length}</b>
                  </span>
                </div>

                {activeErrors.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportingFailed}
                    onClick={exportFailedRows}
                    data-testid="export-failed-rows-btn"
                    className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10"
                  >
                    {exportingFailed ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-4 w-4" />
                    )}
                    تصدير الصفوف المرفوضة (Excel) ({activeErrors.length})
                  </Button>
                )}
              </div>

              {preview.errors.length > 0 && (
                <div className="max-h-48 overflow-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs space-y-1">
                  {preview.errors.slice(0, 100).map((e) => (
                    <div key={e.row}>
                      صف {e.row}: {e.message}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-auto max-h-72 border border-border rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-muted sticky top-0">
                    <tr>
                      {["الرقم الوظيفي", "الاسم", "المسمى", "القسم", "تاريخ التعيين", "الراتب الأساسي"].map((h) => (
                        <th key={h} className="p-2 text-start">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.valid.slice(0, 50).map((r) => (
                      <tr key={r.row} className="border-t border-border">
                        <td className="p-2">{String(r.record.employee_no)}</td>
                        <td className="p-2">{String(r.record.full_name)}</td>
                        <td className="p-2">{String(r.record.job_title)}</td>
                        <td className="p-2">{r.department || "—"}</td>
                        <td className="p-2">{String(r.record.hire_date)}</td>
                        <td className="p-2">{Number(r.record.basic_salary).toLocaleString("ar-SA")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Button
                onClick={submit}
                disabled={busy || preview.valid.length === 0}
                data-testid="submit-employee-import-btn"
                className="gap-2"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {mode === "upsert"
                  ? `تحديث وإضافة ${preview.valid.length} موظف (Bulk Upsert)`
                  : `استيراد ${preview.valid.length} موظف (إضافة جديدة)`}
              </Button>
            </>
          )}

          {result && (
            <div className="rounded-lg border border-border p-4 space-y-3" data-testid="employee-import-result">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm">
                  {result.inserted + result.updated > 0 ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
                  )}
                  <span>
                    {result.mode === "upsert"
                      ? `تمت إضافة ${result.inserted} موظف جديد، وتحديث ${result.updated} موظف حالي، ولم يُعالج ${result.failed}.`
                      : `تمت إضافة ${result.inserted} موظف، ولم يُضف ${result.failed}.`}
                  </span>
                </div>

                {result.errors.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportingFailed}
                    onClick={exportFailedRows}
                    className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/10"
                  >
                    {exportingFailed ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-4 w-4" />
                    )}
                    تصدير الصفوف المرفوضة (Excel)
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap gap-3 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 font-bold">
                  تمت إضافتهم: {result.inserted}
                </span>
                {result.mode === "upsert" && (
                  <span className="px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-700 font-bold">
                    تم تحديثهم: {result.updated}
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-destructive/10 text-destructive font-bold">
                  مرفوضة / فشلت: {result.failed}
                </span>
              </div>

              {result.errors.slice(0, 50).map((e, i) => (
                <div key={i} className="text-xs text-destructive">
                  {e.row ? `صف ${e.row}: ` : ""}
                  {e.message}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
