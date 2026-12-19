import { useEffect, useMemo, useState, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Loader2,
  PlusCircle,
  RefreshCw,
  Table2,
  Upload,
  X,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { queryKeys } from "../../lib/query/query-keys";
import {
  BULK_EXCEL_MODULES,
  buildBulkModuleExampleRow,
  buildBulkModuleTemplateHeaders,
  normalizeBulkModuleRow,
  validateBulkModuleRows,
  type BulkExcelMode,
  type BulkExcelModuleId,
} from "../../lib/business/bulk-excel-modules-rules";
import {
  importBulkModuleFromExcel,
  type BulkModuleImportResult,
} from "../../lib/business/bulk-excel-modules.functions";
import {
  BULK_PHASE2_MODULES,
  buildPhase2ExampleRow,
  buildPhase2TemplateHeaders,
  normalizePhase2Row,
  validatePhase2Rows,
  type BulkExcelPhase2ModuleId,
} from "../../lib/business/bulk-excel-phase2-rules";
import { importBulkPhase2FromExcel } from "../../lib/business/bulk-excel-phase2.functions";

export type AnyBulkExcelModuleId = BulkExcelModuleId | BulkExcelPhase2ModuleId;

function isPhase2Module(id: AnyBulkExcelModuleId): id is BulkExcelPhase2ModuleId {
  return id === "leave_balances" || id === "loans";
}
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";

const MAX_ROWS_PER_FILE = 2000;
const PREVIEW_ROW_LIMIT = 20;
const PREVIEW_COLUMN_LIMIT = 6;

interface ColumnLike {
  key: string;
  ar?: string;
  labelAr?: string;
  titleAr?: string;
  required?: boolean;
  example?: string;
  sample?: string;
}

function getColumnLabel(col: ColumnLike): string {
  return col.ar ?? col.labelAr ?? col.titleAr ?? col.key;
}

function getColumnExample(col: ColumnLike, fallback?: string): string {
  return col.example ?? col.sample ?? fallback ?? "";
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  return String(value);
}

function getSheetRowNumber(row: Record<string, unknown>, fallbackIndex: number): number {
  const sheetRow = row.__sheetRow;
  if (typeof sheetRow === "number" && Number.isSafeInteger(sheetRow) && sheetRow >= 2) {
    return sheetRow;
  }
  return fallbackIndex + 2;
}

export function BulkModuleExcelPanel({ moduleId }: { moduleId: AnyBulkExcelModuleId }) {
  const { company } = useApp();
  const cache = useQueryClient();
  const importFn = useServerFn(importBulkModuleFromExcel);
  const importPhase2Fn = useServerFn(importBulkPhase2FromExcel);

  const [mode, setMode] = useState<BulkExcelMode>("insert");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [lastSubmittedRows, setLastSubmittedRows] = useState<Record<string, unknown>[]>([]);
  const [result, setResult] = useState<Omit<BulkModuleImportResult, "moduleId"> & { moduleId: AnyBulkExcelModuleId } | null>(null);
  const [parseError, setParseError] = useState("");
  const [busy, setBusy] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [exportingFailed, setExportingFailed] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const meta = isPhase2Module(moduleId)
    ? BULK_PHASE2_MODULES[moduleId]
    : BULK_EXCEL_MODULES[moduleId];

  useEffect(() => {
    setRows([]);
    setLastSubmittedRows([]);
    setFileName("");
    setResult(null);
    setParseError("");
    setMode("insert");
    setIsDragOver(false);
  }, [moduleId]);

  const preview = useMemo(
    () =>
      isPhase2Module(moduleId)
        ? validatePhase2Rows(moduleId, rows)
        : validateBulkModuleRows(moduleId, rows),
    [moduleId, rows],
  );
  const activeErrors = result ? result.errors : preview.errors;
  const effectiveMode: BulkExcelMode = meta.supportsUpsert ? mode : "insert";

  const requiredColumnsCount = useMemo(
    () => meta.columns.filter((col) => Boolean(col.required)).length,
    [meta.columns],
  );

  const previewColumns = useMemo(
    () => meta.columns.slice(0, PREVIEW_COLUMN_LIMIT),
    [meta.columns],
  );

  const validByRow = useMemo(() => {
    const map = new Map<number, { row: number; employeeNo: string; record: Record<string, unknown> }>();
    for (const item of preview.valid) {
      map.set(item.row, item);
    }
    return map;
  }, [preview.valid]);

  const errorRowSet = useMemo(() => {
    const set = new Set<number>();
    for (const err of preview.errors) {
      set.add(err.row);
    }
    return set;
  }, [preview.errors]);

  async function downloadTemplate() {
    setDownloadingTemplate(true);
    try {
      const XLSX = await import("xlsx");
      const headers = isPhase2Module(moduleId)
        ? buildPhase2TemplateHeaders(moduleId)
        : buildBulkModuleTemplateHeaders(moduleId);
      const exampleRow = isPhase2Module(moduleId)
        ? buildPhase2ExampleRow(moduleId)
        : buildBulkModuleExampleRow(moduleId);

      const ws = XLSX.utils.aoa_to_sheet([headers, exampleRow]);
      ws["!cols"] = headers.map(() => ({ wch: 22 }));

      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as typeof wb.Workbook;
      XLSX.utils.book_append_sheet(wb, ws, meta.sheetName);

      const guideRows = [
        ["عنوان العمود", "المفتاح البرمجي", "الإلزامية", "مثال توضيحي"],
        ...meta.columns.map((col, idx) => [
          getColumnLabel(col),
          col.key,
          col.required ? "إلزامي" : "اختياري",
          getColumnExample(col, exampleRow[idx]),
        ]),
      ];
      const guideSheet = XLSX.utils.aoa_to_sheet(guideRows);
      guideSheet["!cols"] = [{ wch: 28 }, { wch: 26 }, { wch: 16 }, { wch: 28 }];
      XLSX.utils.book_append_sheet(wb, guideSheet, "دليل الحقول");

      XLSX.writeFile(wb, meta.fileName);
    } finally {
      setDownloadingTemplate(false);
    }
  }

  async function exportFailedRows() {
    if (activeErrors.length === 0) return;
    setExportingFailed(true);
    try {
      const XLSX = await import("xlsx");
      const sourceRows = rows.length > 0 ? rows : lastSubmittedRows;
      const rowBySheetRow = new Map<number, Record<string, unknown>>();
      sourceRows.forEach((row, idx) => {
        rowBySheetRow.set(getSheetRowNumber(row, idx), row);
      });

      const headers = [
        ...meta.columns.map((col) => {
          const label = getColumnLabel(col);
          return col.required ? `${label} *` : label;
        }),
        "رقم الصف",
        "سبب الرفض",
      ];

      const dataRows = activeErrors.map((err) => {
        const rawRow =
          rowBySheetRow.get(err.row) ??
          (err.row >= 2 ? sourceRows[err.row - 2] : undefined);
        const colValues = meta.columns.map((col) => {
          const val = rawRow?.[col.key];
          if (val instanceof Date && !Number.isNaN(val.getTime())) {
            return val.toISOString().slice(0, 10);
          }
          return val ?? "";
        });
        return [...colValues, err.row > 0 ? err.row : "—", err.message];
      });

      const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
      ws["!cols"] = [
        ...meta.columns.map(() => ({ wch: 20 })),
        { wch: 12 },
        { wch: 48 },
      ];

      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as typeof wb.Workbook;
      XLSX.utils.book_append_sheet(wb, ws, "الصفوف المرفوضة");

      const baseName = meta.fileName.replace(/\.xlsx$/i, "");
      XLSX.writeFile(wb, `الصفوف_المرفوضة_${baseName}.xlsx`);
    } finally {
      setExportingFailed(false);
    }
  }

  async function handleFile(file: File) {
    setBusy(true);
    setRows([]);
    setLastSubmittedRows([]);
    setResult(null);
    setParseError("");
    setFileName(file.name);

    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false, raw: true });
      const firstSheetName = wb.SheetNames[0];
      const sheet = firstSheetName ? wb.Sheets[firstSheetName] : undefined;
      if (!sheet) {
        setParseError("لم يتم العثور على ورقة بيانات صالحة داخل الملف.");
        return;
      }

      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const mapped = json
        .filter((row) =>
          Object.entries(row).some(
            ([k, v]) => k !== "__rowNum__" && String(v ?? "").trim() !== "",
          ),
        )
        .map((row, index) => {
          const rawRowNum = (row as Record<string, unknown>).__rowNum__;
          const sheetRow =
            typeof rawRowNum === "number" && Number.isSafeInteger(rawRowNum)
              ? rawRowNum + 1
              : index + 2;
          return {
            ...(isPhase2Module(moduleId)
              ? normalizePhase2Row(moduleId, row)
              : normalizeBulkModuleRow(moduleId, row)),
            __sheetRow: sheetRow,
          };
        });

      if (mapped.length > MAX_ROWS_PER_FILE) {
        setParseError(`الحد الأقصى ${MAX_ROWS_PER_FILE.toLocaleString("en-US")} صف في الملف الواحد.`);
        return;
      }

      if (mapped.length === 0) {
        setParseError("لم يتم العثور على بيانات في الورقة الأولى. استخدم النموذج الجاهز.");
        return;
      }

      setRows(mapped);
    } catch {
      setParseError("تعذر قراءة الملف. تأكد أنه ملف إكسيل صالح بصيغة xlsx أو xls أو csv.");
      setRows([]);
    } finally {
      setBusy(false);
    }
  }

  function clearSelectedFile() {
    setFileName("");
    setRows([]);
    setLastSubmittedRows([]);
    setResult(null);
    setParseError("");
  }

  function handleDragOver(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    if (!busy) setIsDragOver(true);
  }

  function handleDragLeave(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragOver(false);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragOver(false);
    if (busy) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleFile(dropped);
    }
  }

  async function submit() {
    if (busy || !rows.length || !company.id || preview.errors.length > 0) return;
    setBusy(true);
    try {
      const response = isPhase2Module(moduleId)
        ? await importPhase2Fn({
            data: {
              companyId: company.id,
              moduleId,
              mode: effectiveMode,
              rows,
            },
          })
        : await importFn({
            data: {
              companyId: company.id,
              moduleId,
              mode: effectiveMode,
              rows,
            },
          });
      setResult(response);
      if (response.inserted + response.updated > 0) {
        setLastSubmittedRows(rows);
        setRows([]);
        await Promise.allSettled(
          [queryKeys.employees.all, queryKeys.bootstrap.all].map((queryKey) =>
            cache.invalidateQueries({ queryKey }),
          ),
        );
      }
    } catch (e: unknown) {
      const message = e instanceof Error && e.message ? e.message : "تعذر رفع البيانات وحفظها";
      setResult({
        moduleId,
        mode: effectiveMode,
        inserted: 0,
        updated: 0,
        failed: rows.length,
        errors: [{ row: 0, message }],
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="grid gap-4 xl:grid-cols-[minmax(280px,1fr)_minmax(0,2.6fr)] items-start"
      dir="rtl"
      data-testid={`bulk-module-panel-${moduleId}`}
    >
      {/* Step 1: Template download & import mode */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-bold">1. {meta.titleAr}</CardTitle>
          <CardDescription>{meta.subtitleAr}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 font-semibold">
              <Info className="h-3.5 w-3.5" />
              الأعمدة الإلزامية: {requiredColumnsCount} من {meta.columns.length}
            </Badge>
            <Badge variant="outline" className="font-semibold">
              الحد الأقصى: 2,000 صف / ملف
            </Badge>
          </div>

          <p className="text-xs leading-6 text-muted-foreground">
            يتضمن النموذج ورقة البيانات مع صف مثال توضيحي وورقة «دليل الحقول». استخدم الورقة الأولى
            فقط واحفظ التواريخ بصيغة YYYY-MM-DD والأرقام التعريفية كنص.
          </p>

          <Button
            type="button"
            variant="outline"
            onClick={downloadTemplate}
            disabled={downloadingTemplate}
            data-testid={`download-template-${moduleId}`}
            className="w-full gap-2"
          >
            {downloadingTemplate ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            تحميل نموذج الإكسيل الجاهز (.xlsx)
          </Button>

          {meta.supportsUpsert && (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-semibold text-foreground">وضع حفظ البيانات</div>
              <div
                className="grid grid-cols-1 gap-2"
                role="radiogroup"
                aria-label="وضع استيراد البيانات"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "insert"}
                  data-testid={`mode-insert-${moduleId}`}
                  onClick={() => {
                    setMode("insert");
                    setResult(null);
                  }}
                  className={`text-start rounded-xl border p-3 transition-all cursor-pointer ${
                    mode === "insert"
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-foreground">
                    <PlusCircle className="h-4 w-4 text-primary shrink-0" />
                    إضافة جديدة فقط
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    ينشئ سجلات جديدة فقط دون تعديل السجلات المسجلة مسبقاً.
                  </p>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={mode === "upsert"}
                  data-testid={`mode-upsert-${moduleId}`}
                  onClick={() => {
                    setMode("upsert");
                    setResult(null);
                  }}
                  className={`text-start rounded-xl border p-3 transition-all cursor-pointer ${
                    mode === "upsert"
                      ? "border-primary bg-primary/5 ring-2 ring-primary/20"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-foreground">
                    <RefreshCw className="h-4 w-4 text-primary shrink-0" />
                    إضافة وتحديث الموجود
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    يحدّث السجلات المطابقة الحالية تلقائياً ويضيف السجلات الجديدة.
                  </p>
                </button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 2: Upload, live preview, validation errors & submit */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-bold">2. رفع الملف ومعاينة البيانات</CardTitle>
          <CardDescription>
            ارفع ملف الإكسيل بعد تعبئته للتحقق الفوري من صحة الصفوف قبل الحفظ في النظام.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-xl p-7 cursor-pointer transition-colors ${
              isDragOver
                ? "border-primary bg-primary/5"
                : "border-border hover:bg-muted/50"
            }`}
          >
            <Upload className="h-7 w-7 text-primary" />
            <span className="text-sm font-bold text-foreground">
              {fileName || "اسحب ملف الإكسيل هنا أو انقر لاختيار ملف"}
            </span>
            <span className="text-xs text-muted-foreground">
              الصيغ المدعومة: .xlsx · .xls · .csv
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              aria-label={`رفع ملف ${meta.titleAr}`}
              data-testid={`upload-input-${moduleId}`}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleFile(file);
              }}
            />
          </label>

          {fileName && !busy && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="h-4 w-4 text-primary shrink-0" />
                <span className="truncate font-medium">{fileName}</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearSelectedFile}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5 ms-1" />
                مسح
              </Button>
            </div>
          )}

          {parseError && (
            <div
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
              role="alert"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-4">
              {/* Compact validation status strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                  <span>
                    إجمالي الصفوف: <b>{rows.length}</b>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    صفوف صالحة: <b>{preview.valid.length}</b>
                  </span>
                  <span className={preview.errors.length > 0 ? "text-destructive" : "text-muted-foreground"}>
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
                    data-testid={`export-failed-${moduleId}`}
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

              {/* Scrollable compact preview table */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Table2 className="h-3.5 w-3.5 text-primary" />
                    معاينة البيانات المقروءة
                  </span>
                  <span>
                    عرض أول {Math.min(rows.length, PREVIEW_ROW_LIMIT)} صف من {rows.length}
                    {meta.columns.length > PREVIEW_COLUMN_LIMIT
                      ? ` · أول ${PREVIEW_COLUMN_LIMIT} أعمدة من ${meta.columns.length}`
                      : ""}
                  </span>
                </div>

                <div className="overflow-auto max-h-64 rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted sticky top-0 z-10">
                      <tr>
                        <th className="p-2 text-start font-semibold whitespace-nowrap">الصف</th>
                        {previewColumns.map((col) => (
                          <th key={col.key} className="p-2 text-start font-semibold whitespace-nowrap">
                            {getColumnLabel(col)}
                            {col.required ? " *" : ""}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(0, PREVIEW_ROW_LIMIT).map((row, idx) => {
                        const sheetRow = getSheetRowNumber(row, idx);
                        const validEntry = validByRow.get(sheetRow);
                        const hasError = errorRowSet.has(sheetRow);
                        return (
                          <tr
                            key={`${sheetRow}-${idx}`}
                            className={`border-t border-border ${
                              hasError ? "bg-destructive/5" : "hover:bg-muted/30"
                            }`}
                          >
                            <td className="p-2 font-mono text-muted-foreground whitespace-nowrap">
                              {sheetRow}
                            </td>
                            {previewColumns.map((col) => {
                              const resolvedValue =
                                validEntry?.record[col.key] !== undefined &&
                                validEntry.record[col.key] !== ""
                                  ? validEntry.record[col.key]
                                  : col.key === "employee_no" && validEntry?.employeeNo
                                    ? validEntry.employeeNo
                                    : row[col.key];
                              return (
                                <td key={col.key} className="p-2 whitespace-nowrap max-w-[200px] truncate">
                                  {formatCellValue(resolvedValue)}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Primary CTA */}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  onClick={submit}
                  disabled={busy || !company.id || preview.valid.length === 0 || preview.errors.length > 0}
                  data-testid={`submit-import-${moduleId}`}
                  className="gap-2"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  رفع وحفظ البيانات في النظام
                </Button>
                {preview.errors.length > 0 && (
                  <span className="text-xs text-destructive">
                    أصلح الصفوف التي بها أخطاء وأعد رفع الملف للمتابعة.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Result banner */}
          {result && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                result.inserted + result.updated > 0 && result.failed === 0
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : result.inserted + result.updated > 0
                    ? "border-amber-500/30 bg-amber-500/5"
                    : "border-destructive/30 bg-destructive/5"
              }`}
              data-testid={`import-result-${moduleId}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                  {result.inserted + result.updated > 0 ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
                  )}
                  <span>
                    تمت الإضافة: {result.inserted} · تم التحديث: {result.updated}
                    {result.failed > 0 ? ` · مرفوضة: ${result.failed}` : ""}
                  </span>
                </div>

                {rows.length === 0 && activeErrors.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportingFailed}
                    onClick={exportFailedRows}
                    data-testid={`export-failed-${moduleId}`}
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
            </div>
          )}

          {/* Clear error table (validation or server errors) */}
          {activeErrors.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-destructive flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  الأخطاء والصفوف المرفوضة ({activeErrors.length})
                </h4>
              </div>
              <div className="overflow-auto max-h-56 rounded-lg border border-destructive/30 bg-destructive/5">
                <table className="w-full text-xs">
                  <thead className="bg-destructive/10 sticky top-0">
                    <tr>
                      <th className="p-2 text-start font-semibold w-24">الصف</th>
                      <th className="p-2 text-start font-semibold">السبب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeErrors.map((err, idx) => (
                      <tr key={`${err.row}-${idx}`} className="border-t border-destructive/20">
                        <td className="p-2 font-mono font-semibold text-destructive whitespace-nowrap">
                          {err.row > 0 ? err.row : "عام"}
                        </td>
                        <td className="p-2 text-destructive">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
