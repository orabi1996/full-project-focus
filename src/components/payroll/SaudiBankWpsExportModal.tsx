import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  FileCode2,
  FileSpreadsheet,
  Landmark,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  MUDAD_JUSTIFICATION_CODES,
  SAUDI_BANK_WPS_TEMPLATES,
  buildSaudiBankWPSContent,
  buildSaudiBankWPSPackage,
  isValidIbanMod97,
  validateMudadSalaryParity,
  type MudadJustificationCode,
  type MudadJustificationMap,
  type MudadSalaryParityResult,
  type SaudiBankWpsTemplate,
  type SaudiWpsBankKey,
  type WPSRecord,
} from "../../lib/utils/export-helpers";
import { formatPayrollMoney } from "../../lib/business/payroll-country";
import { cn } from "../../lib/utils";
import type { Employee, EmployeePayrollDetail, PayrollRun } from "../../types";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

export interface SaudiBankWpsExportSuccessPayload {
  bankKey: SaudiWpsBankKey;
  bankNameAr: string;
  fileName: string;
  recordCount: number;
  totalNet: number;
  mudadJustificationsCount?: number;
  mudadJustifiedEmployeeIds?: string[];
}

export interface SaudiBankWpsExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  run: PayrollRun | null | undefined;
  details: EmployeePayrollDetail[];
  employees?: Employee[];
  /** Establishment CR / MOL / Unified Number included in the WPS SCR header. */
  establishmentId?: string;
  /** Optional employer bank code used to pre-select a matching Saudi bank card. */
  employerBankCode?: string;
  /** Optional default bank selection (defaults to matching employerBankCode or "alrajhi"). */
  defaultBankKey?: SaudiWpsBankKey;
  /** Optional callback fired after the WPS file download is triggered. */
  onExportSuccess?: (payload: SaudiBankWpsExportSuccessPayload) => void;
}

interface EvaluatedWpsEmployeeRow {
  detail: EmployeePayrollDetail;
  employee?: Employee;
  normalizedIban: string;
  hasIban: boolean;
  ibanValid: boolean;
  contractedSalary: number;
  parity: MudadSalaryParityResult;
}

const SAUDI_BANKS: readonly SaudiBankWpsTemplate[] = Object.values(
  SAUDI_BANK_WPS_TEMPLATES,
);

const MUDAD_JUSTIFICATION_ENTRIES = Object.entries(
  MUDAD_JUSTIFICATION_CODES,
) as Array<[MudadJustificationCode, string]>;

function resolveInitialBankKey(
  defaultBankKey?: SaudiWpsBankKey,
  employerBankCode?: string,
): SaudiWpsBankKey {
  if (defaultBankKey && SAUDI_BANK_WPS_TEMPLATES[defaultBankKey]) {
    return defaultBankKey;
  }
  const normalizedCode = (employerBankCode ?? "").trim().toUpperCase();
  if (normalizedCode) {
    const matched = SAUDI_BANKS.find(
      (bank) =>
        bank.bankCode.toUpperCase() === normalizedCode ||
        bank.swiftBic.toUpperCase() === normalizedCode ||
        bank.sarieCode === normalizedCode,
    );
    if (matched) return matched.key;
  }
  return "alrajhi";
}

function resolveContractedSalary(
  detail: EmployeePayrollDetail,
  employee?: Employee,
): number {
  if (employee) {
    if (
      typeof employee.totalSalary === "number" &&
      Number.isFinite(employee.totalSalary) &&
      employee.totalSalary > 0
    ) {
      return employee.totalSalary;
    }
    const employeeSum =
      (employee.basicSalary || 0) +
      (employee.housingAllowance || 0) +
      (employee.transportAllowance || 0) +
      (employee.otherAllowances || 0);
    if (employeeSum > 0) return employeeSum;
  }
  if (
    typeof detail.grossSalary === "number" &&
    Number.isFinite(detail.grossSalary) &&
    detail.grossSalary > 0
  ) {
    return detail.grossSalary;
  }
  return (
    (detail.basicSalary || 0) +
    (detail.housingAllowance || 0) +
    (detail.transportAllowance || 0) +
    (detail.otherAllowances || 0)
  );
}

function triggerBankFileDownload(
  fileName: string,
  content: string,
  fileExtension: SaudiBankWpsTemplate["fileExtension"],
): void {
  const mimeType =
    fileExtension === "csv"
      ? "text/csv;charset=utf-8;"
      : "text/plain;charset=utf-8;";
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", fileName);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const SaudiBankWpsExportModal: React.FC<SaudiBankWpsExportModalProps> = ({
  open,
  onOpenChange,
  run,
  details,
  employees = [],
  establishmentId = "",
  employerBankCode,
  defaultBankKey,
  onExportSuccess,
}) => {
  const [userSelectedBankKey, setUserSelectedBankKey] =
    useState<SaudiWpsBankKey | null>(null);
  const [userEstablishmentId, setUserEstablishmentId] = useState<string | null>(
    null,
  );
  const [justifications, setJustifications] = useState<
    Record<string, MudadJustificationCode | "">
  >({});
  const [justificationNotes, setJustificationNotes] = useState<
    Record<string, string>
  >({});

  const selectedBankKey =
    userSelectedBankKey ?? resolveInitialBankKey(defaultBankKey, employerBankCode);
  const establishmentIdInput = userEstablishmentId ?? establishmentId.trim();

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setUserSelectedBankKey(null);
      setUserEstablishmentId(null);
    }
    onOpenChange(nextOpen);
  };

  const selectedTemplate = SAUDI_BANK_WPS_TEMPLATES[selectedBankKey];
  const currency = run?.currency || "SAR";
  const periodLabel = run
    ? `${String(run.periodMonth).padStart(2, "0")}/${run.periodYear}`
    : "--/----";
  const salaryYearMonth = run
    ? `${run.periodYear}${String(run.periodMonth).padStart(2, "0")}`
    : "";

  const employeeLookup = useMemo(() => {
    const byId = new Map<string, Employee>();
    const byNo = new Map<string, Employee>();
    for (const emp of employees) {
      if (emp.id) byId.set(emp.id, emp);
      if (emp.employeeNo) byNo.set(emp.employeeNo, emp);
    }
    return { byId, byNo };
  }, [employees]);

  const evaluatedRows = useMemo<EvaluatedWpsEmployeeRow[]>(() => {
    return details.map((detail) => {
      const employee =
        employeeLookup.byId.get(detail.employeeId) ??
        employeeLookup.byNo.get(detail.employeeNo);
      const rawIban = detail.iban || employee?.iban || "";
      const normalizedIban = rawIban.replace(/\s+/g, "").toUpperCase();
      const hasIban = normalizedIban.length > 0;
      const ibanValid = hasIban && isValidIbanMod97(normalizedIban);
      const contractedSalary = resolveContractedSalary(detail, employee);
      const selectedCode = justifications[detail.employeeId] || null;
      const parity = validateMudadSalaryParity(
        contractedSalary,
        detail.netSalary,
        selectedCode,
      );

      return {
        detail,
        employee,
        normalizedIban,
        hasIban,
        ibanValid,
        contractedSalary,
        parity,
      };
    });
  }, [details, employeeLookup, justifications]);

  const readiness = useMemo(() => {
    const totalCount = evaluatedRows.length;
    const validIbanCount = evaluatedRows.filter((r) => r.ibanValid).length;
    const invalidIbanRows = evaluatedRows.filter((r) => !r.ibanValid);
    const flaggedParityRows = evaluatedRows.filter(
      (r) => r.parity.requiresJustification || !r.parity.valid,
    );
    const unresolvedParityRows = evaluatedRows.filter((r) => !r.parity.valid);
    const justifiedParityCount = evaluatedRows.filter(
      (r) => r.parity.status === "justified",
    ).length;
    const compliantParityCount = evaluatedRows.filter(
      (r) => r.parity.status === "compliant",
    ).length;
    const totalNet = evaluatedRows.reduce(
      (sum, row) => sum + (Number.isFinite(row.detail.netSalary) ? row.detail.netSalary : 0),
      0,
    );

    const isReady =
      totalCount > 0 &&
      invalidIbanRows.length === 0 &&
      unresolvedParityRows.length === 0 &&
      establishmentIdInput.trim().length > 0;

    return {
      totalCount,
      validIbanCount,
      invalidIbanRows,
      flaggedParityRows,
      unresolvedParityRows,
      justifiedParityCount,
      compliantParityCount,
      totalNet,
      isReady,
    };
  }, [evaluatedRows, establishmentIdInput]);

  const resolvedEstablishmentId = establishmentIdInput.trim();
  const previewFileName = selectedTemplate.formatFileName(
    resolvedEstablishmentId || "ESTABLISHMENT",
    salaryYearMonth || "YYYYMM",
  );

  const mudadJustificationsMap = useMemo<MudadJustificationMap>(() => {
    const map: MudadJustificationMap = {};
    for (const [employeeId, code] of Object.entries(justifications)) {
      if (code) {
        const note = justificationNotes[employeeId]?.trim();
        map[employeeId] = note ? { code, note } : { code };
      }
    }
    return map;
  }, [justifications, justificationNotes]);

  const wpsRecords = useMemo<WPSRecord[]>(
    () =>
      evaluatedRows.map(({ detail, employee, normalizedIban }) => ({
        employeeId: detail.employeeId,
        employeeNo: detail.employeeNo,
        nationalIdOrIqama: employee?.nationalIdOrIqama ?? null,
        employeeName: detail.employeeName,
        iban: normalizedIban,
        basicSalary: detail.basicSalary,
        housingAllowance: detail.housingAllowance,
        otherEarnings:
          (detail.transportAllowance || 0) +
          (detail.overtimeAmount || 0) +
          (detail.retroAdjustments || 0),
        otherAllowances: detail.otherAllowances || 0,
        bonusAmount: detail.bonusAmount || 0,
        deductions: detail.totalDeductions,
        netSalary: detail.netSalary,
      })),
    [evaluatedRows],
  );

  const previewSummary = useMemo(() => {
    const previewDate = run
      ? `${run.periodYear}-${String(run.periodMonth).padStart(2, "0")}-28`
      : "2026-01-28";
    const previewOptions = {
      establishmentId: resolvedEstablishmentId || "ESTABLISHMENT",
      employerBankCode: selectedTemplate.bankCode,
      fileCreationDate: previewDate,
      fileCreationTime: "09:00",
      salaryYearMonth: salaryYearMonth || "YYYYMM",
      records: wpsRecords,
      mudadJustifications: mudadJustificationsMap,
    };
    const pkg = buildSaudiBankWPSPackage(selectedBankKey, previewOptions);
    const content = buildSaudiBankWPSContent(selectedBankKey, previewOptions);
    const lines = content.trim().split("\n");
    return {
      pkg,
      previewLines: lines.slice(0, 4),
      totalLines: lines.length,
    };
  }, [
    run,
    resolvedEstablishmentId,
    selectedTemplate.bankCode,
    salaryYearMonth,
    wpsRecords,
    mudadJustificationsMap,
    selectedBankKey,
  ]);

  const delimiterLabel =
    selectedTemplate.delimiter === "|"
      ? "عمودي (|)"
      : selectedTemplate.delimiter === "\t"
        ? "جدولة (TAB)"
        : "فاصلة (,)";

  const handleDownload = () => {
    if (!run || details.length === 0) {
      toast.error("لا توجد سجلات موظفين في المسير المختار لتصدير ملف البنك.");
      return;
    }

    if (!resolvedEstablishmentId) {
      toast.error(
        "يرجى إدخال رقم المنشأة أو السجل التجاري المعتمد قبل تحميل ملف البنك.",
      );
      return;
    }

    if (readiness.invalidIbanRows.length > 0) {
      const sampleNames = readiness.invalidIbanRows
        .slice(0, 3)
        .map((r) => `${r.detail.employeeName} (${r.detail.employeeNo})`)
        .join("، ");
      toast.error(
        `يوجد ${readiness.invalidIbanRows.length} موظف لديهم آيبان مفقود أو غير مطابق لخوارزمية Mod-97 (${sampleNames}). يرجى تصحيح بيانات الآيبان أولاً.`,
      );
      return;
    }

    if (readiness.unresolvedParityRows.length > 0) {
      const sampleNames = readiness.unresolvedParityRows
        .slice(0, 3)
        .map((r) => `${r.detail.employeeName} (${r.parity.dropPercent}%)`)
        .join("، ");
      toast.error(
        `يتطلب الامتثال لمنصة مدد اختيار رمز تبرير لعدد ${readiness.unresolvedParityRows.length} موظف تجاوز انخفاض صافي راتبهم 20% (${sampleNames}).`,
      );
      return;
    }

    const now = new Date();
    const fileCreationDate = now.toISOString().split("T")[0];
    const fileCreationTime = `${String(now.getHours()).padStart(2, "0")}${String(
      now.getMinutes(),
    ).padStart(2, "0")}`;

    const exportOptions = {
      establishmentId: resolvedEstablishmentId,
      employerBankCode: selectedTemplate.bankCode,
      fileCreationDate,
      fileCreationTime,
      salaryYearMonth,
      records: wpsRecords,
      mudadJustifications: mudadJustificationsMap,
    };

    const exportPackage = buildSaudiBankWPSPackage(selectedBankKey, exportOptions);
    const content = buildSaudiBankWPSContent(selectedBankKey, exportOptions);

    const fileName = selectedTemplate.formatFileName(
      resolvedEstablishmentId,
      salaryYearMonth,
    );

    triggerBankFileDownload(fileName, content, selectedTemplate.fileExtension);

    const justificationSuffix =
      exportPackage.mudadJustificationsCount > 0
        ? ` مع تضمين ${exportPackage.mudadJustificationsCount} رمز تبرير مدد.`
        : ".";
    toast.success(
      `تم تحميل ملف ${selectedTemplate.nameAr} (${fileName}) بنجاح لعدد ${wpsRecords.length} موظف${justificationSuffix}`,
    );

    onExportSuccess?.({
      bankKey: selectedBankKey,
      bankNameAr: selectedTemplate.nameAr,
      fileName,
      recordCount: wpsRecords.length,
      totalNet: readiness.totalNet,
      mudadJustificationsCount: exportPackage.mudadJustificationsCount,
      mudadJustifiedEmployeeIds: exportPackage.mudadJustifiedEmployeeIds,
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        dir="rtl"
        data-testid="saudi-bank-wps-modal"
        className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 text-right"
      >
        <DialogHeader className="text-right space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-black text-foreground">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Landmark className="h-5 w-5" aria-hidden="true" />
              </span>
              <span>تصدير ملف حماية الأجور (WPS) ومدد للبنوك السعودية</span>
            </DialogTitle>
            <Badge
              variant="outline"
              className="rounded-lg border-primary/30 bg-primary/5 px-2.5 py-1 text-[11px] font-bold text-primary"
            >
              7 قوالب بنوك سعودية معتمدة
            </Badge>
          </div>
          <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
            اختر البنك السعودي المعتمد للمنشأة وتحقق من جاهزية الآيبان (Mod-97) ومطابقة
            الأجور لمنصة مدد قبل تنزيل ملف الرواتب.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 mt-1">
          {/* Run Summary & Establishment ID Strip */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-2xl border border-border/80 bg-muted/30 p-3.5 text-xs">
            <div className="space-y-1">
              <label
                htmlFor="wps-establishment-id"
                className="flex items-center gap-1.5 font-bold text-foreground"
              >
                <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>رقم المنشأة / السجل التجاري *</span>
              </label>
              <input
                id="wps-establishment-id"
                type="text"
                dir="ltr"
                value={establishmentIdInput}
                onChange={(e) => setUserEstablishmentId(e.target.value)}
                placeholder="مثال: 7001234567"
                className="h-9 w-full rounded-xl border border-border/80 bg-card px-3 font-mono text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="flex flex-col justify-center rounded-xl border border-border/60 bg-card px-3 py-2">
              <span className="text-[10px] text-muted-foreground">
                الدورة المالية وإجمالي الصافي
              </span>
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span
                  dir="ltr"
                  className="font-mono text-xs font-black text-foreground tabular-nums"
                >
                  {periodLabel}
                </span>
                <span className="font-black text-primary tabular-nums">
                  {formatPayrollMoney(readiness.totalNet, currency)}
                </span>
              </div>
              <span className="text-[10px] text-muted-foreground">
                إجمالي المشمولين: {readiness.totalCount} موظف
              </span>
            </div>

            <div className="flex flex-col justify-center rounded-xl border border-border/60 bg-card px-3 py-2">
              <span className="text-[10px] text-muted-foreground">
                اسم الملف الناتج ({selectedTemplate.encoding})
              </span>
              <span
                dir="ltr"
                title={previewFileName}
                className="mt-0.5 truncate font-mono text-[11px] font-bold text-foreground"
              >
                {previewFileName}
              </span>
              <span className="text-[10px] text-muted-foreground">
                الحد الأقصى للدفعة: {selectedTemplate.maxBatchRecords.toLocaleString("en-US")}{" "}
                سجل
              </span>
            </div>
          </div>

          {/* 7 Saudi Banks Selector Grid */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <FileSpreadsheet className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>1. اختر قالب البنك السعودي</span>
              </h3>
              <span className="text-[11px] text-muted-foreground">
                البنك المختار:{" "}
                <strong className="text-foreground">{selectedTemplate.nameAr}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SAUDI_BANKS.map((bank) => {
                const isSelected = bank.key === selectedBankKey;
                return (
                  <button
                    key={bank.key}
                    type="button"
                    data-testid={`saudi-bank-card-${bank.key}`}
                    aria-pressed={isSelected}
                    onClick={() => setUserSelectedBankKey(bank.key)}
                    className={cn(
                      "group relative flex flex-col justify-between gap-2.5 rounded-2xl border p-3 text-right transition-all cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary/10 shadow-xs ring-1 ring-primary/30"
                        : "border-border/75 bg-card hover:border-primary/40 hover:bg-muted/30",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-black text-foreground">
                          {bank.nameAr}
                        </p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {bank.nameEn}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/30 bg-background",
                        )}
                      >
                        {isSelected && (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <Badge
                        variant="secondary"
                        className="rounded-md px-1.5 py-0.5 font-mono font-bold"
                      >
                        سريع: {bank.sarieCode}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="rounded-md px-1.5 py-0.5 font-mono font-semibold"
                      >
                        {bank.swiftBic}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono font-bold uppercase",
                          isSelected
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border text-muted-foreground",
                        )}
                      >
                        .{bank.fileExtension.toUpperCase()}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Pre-Export Readiness Checks */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-xs font-black text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>2. فحوصات الجاهزية والامتثال قبل التصدير</span>
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* Check A: IBAN Mod-97 Verification */}
              <div
                data-testid="saudi-wps-iban-check"
                className={cn(
                  "rounded-2xl border p-3.5 space-y-2.5",
                  readiness.invalidIbanRows.length === 0 && readiness.totalCount > 0
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-destructive/35 bg-destructive/5",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard
                      className={cn(
                        "h-4 w-4",
                        readiness.invalidIbanRows.length === 0 && readiness.totalCount > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-destructive",
                      )}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-black text-foreground">
                      فحص الآيبان البنكي (ISO Mod-97)
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[11px] font-bold tabular-nums",
                      readiness.invalidIbanRows.length === 0 && readiness.totalCount > 0
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-destructive/40 bg-destructive/10 text-destructive",
                    )}
                  >
                    {readiness.validIbanCount} / {readiness.totalCount} آيبان صالح
                  </Badge>
                </div>

                {readiness.totalCount === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    لا يوجد موظفون في هذا المسير للتحقق من حساباتهم البنكية.
                  </p>
                ) : readiness.invalidIbanRows.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      جميع حسابات الآيبان ({readiness.validIbanCount}) صالحة ومطابقة لمعيار
                      Mod-97-10.
                    </span>
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium text-destructive">
                      يوجد {readiness.invalidIbanRows.length} موظف بآيبان مفقود أو غير صالح:
                    </p>
                    <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5 text-[11px]">
                      {readiness.invalidIbanRows.map(({ detail, hasIban, normalizedIban }) => (
                        <li
                          key={detail.id || detail.employeeId}
                          className="flex items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-card px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <span className="block truncate font-bold text-foreground">
                              {detail.employeeName}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {detail.employeeNo}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold text-destructive">
                            {hasIban ? `${normalizedIban} (Mod-97 غير صالح)` : "آيبان مفقود"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Check B: Mudad Salary Parity (>20% Net Drop Guard) */}
              <div
                data-testid="saudi-wps-mudad-check"
                className={cn(
                  "rounded-2xl border p-3.5 space-y-2.5",
                  readiness.unresolvedParityRows.length === 0
                    ? "border-emerald-500/30 bg-emerald-500/5"
                    : "border-amber-500/40 bg-amber-500/5",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {readiness.unresolvedParityRows.length === 0 ? (
                      <ShieldCheck
                        className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <ShieldAlert
                        className="h-4 w-4 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-xs font-black text-foreground">
                      مطابقة أجور مدد (حد انخفاض 20%)
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[11px] font-bold tabular-nums",
                      readiness.unresolvedParityRows.length === 0
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                    )}
                  >
                    {readiness.unresolvedParityRows.length === 0
                      ? `متوافق (${readiness.compliantParityCount + readiness.justifiedParityCount}/${readiness.totalCount})`
                      : `${readiness.unresolvedParityRows.length} يتطلب تبرير مدد`}
                  </Badge>
                </div>

                {readiness.totalCount === 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    لا توجد بيانات رواتب لفحص مطابقة منصة مدد.
                  </p>
                ) : readiness.flaggedParityRows.length === 0 ? (
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      جميع صافي الرواتب ضمن الحد المسموح به في منصة مدد (لا يوجد انخفاض يتجاوز
                      20%).
                    </span>
                  </p>
                ) : (
                  <div className="space-y-2">
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        انخفاض يتجاوز 20% عن الأجر التعاقدي لعدد{" "}
                        {readiness.flaggedParityRows.length} موظف (اختر رمز التبرير المعتمد):
                      </span>
                    </p>
                    <ul className="max-h-44 space-y-2 overflow-y-auto pr-0.5 text-[11px]">
                      {readiness.flaggedParityRows.map(({ detail, parity }) => {
                        const isJustified = parity.status === "justified";
                        return (
                          <li
                            key={detail.id || detail.employeeId}
                            className={cn(
                              "rounded-xl border bg-card p-2.5 space-y-1.5",
                              isJustified
                                ? "border-emerald-500/30"
                                : "border-amber-500/35",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="block truncate font-bold text-foreground">
                                  {detail.employeeName}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  العقد:{" "}
                                  {formatPayrollMoney(parity.contractedSalary, currency)} ←
                                  الصافي: {formatPayrollMoney(parity.netPay, currency)}
                                </span>
                              </div>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "shrink-0 font-mono text-[10px] font-black",
                                  isJustified
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                    : "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                                )}
                              >
                                -{parity.dropPercent}%
                              </Badge>
                            </div>

                            {parity.requiresJustification ? (
                              <div className="space-y-1.5">
                                <select
                                  aria-label={`رمز تبرير مدد للموظف ${detail.employeeName}`}
                                  value={justifications[detail.employeeId] ?? ""}
                                  onChange={(e) =>
                                    setJustifications((prev) => ({
                                      ...prev,
                                      [detail.employeeId]: e.target.value as
                                        | MudadJustificationCode
                                        | "",
                                    }))
                                  }
                                  className="h-8 w-full rounded-lg border border-border/80 bg-background px-2 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
                                >
                                  <option value="">— اختر رمز تبرير مدد المعتمد —</option>
                                  {MUDAD_JUSTIFICATION_ENTRIES.map(([code, label]) => (
                                    <option key={code} value={code}>
                                      {label} ({code})
                                    </option>
                                  ))}
                                </select>
                                {justifications[detail.employeeId] && (
                                  <input
                                    type="text"
                                    aria-label={`ملاحظة تبرير مدد للموظف ${detail.employeeName}`}
                                    value={justificationNotes[detail.employeeId] ?? ""}
                                    onChange={(e) =>
                                      setJustificationNotes((prev) => ({
                                        ...prev,
                                        [detail.employeeId]: e.target.value,
                                      }))
                                    }
                                    placeholder="ملاحظة تبرير اختيارية لمنصة مدد (مثال: إجازة غير مدفوعة 10 أيام)"
                                    className="h-7 w-full rounded-lg border border-border/70 bg-background px-2 text-[10px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                                  />
                                )}
                              </div>
                            ) : (
                              <p className="text-[10px] text-destructive">{parity.messageAr}</p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
          {/* Live Bank Template & Mudad Justification Preview */}
          <div
            data-testid="saudi-wps-file-preview"
            className="rounded-2xl border border-border/80 bg-muted/20 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <FileCode2 className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>3. معاينة بنية ملف البنك ورموز تبرير مدد</span>
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <Badge variant="outline" className="rounded-md font-mono font-semibold">
                  الفاصل: {delimiterLabel}
                </Badge>
                <Badge variant="outline" className="rounded-md font-semibold">
                  {selectedTemplate.requiresBankReferenceColumn
                    ? "يتضمن عمود مرجع البنك"
                    : "بدون عمود مرجع البنك"}
                </Badge>
                <Badge
                  data-testid="saudi-wps-mudad-summary"
                  variant="outline"
                  className={cn(
                    "rounded-md font-bold tabular-nums",
                    readiness.unresolvedParityRows.length > 0
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : previewSummary.pkg.mudadJustificationsCount > 0
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-border text-muted-foreground",
                  )}
                >
                  تبريرات مدد المرفقة: {previewSummary.pkg.mudadJustificationsCount} /{" "}
                  {readiness.flaggedParityRows.length}
                </Badge>
              </div>
            </div>

            {readiness.unresolvedParityRows.length > 0 ? (
              <p
                role="status"
                data-testid="saudi-wps-mudad-missing-warning"
                className="flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  تنبيه مدد: لا يزال هناك {readiness.unresolvedParityRows.length} موظف بانخفاض
                  صافي يتجاوز 20% دون رمز تبرير مدد مرفق؛ يرجى تحديد التبرير قبل التحميل.
                </span>
              </p>
            ) : previewSummary.pkg.mudadJustificationsCount > 0 ? (
              <p
                data-testid="saudi-wps-mudad-attached-notice"
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  تم إرفاق رموز تبرير مدد لعدد {previewSummary.pkg.mudadJustificationsCount} موظف
                  وسيتم تضمينها تلقائياً في عمود MUDAD_JUSTIFICATION_CODE داخل الملف البنكي.
                </span>
              </p>
            ) : null}

            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
                <span>
                  الأعمدة المعتمدة ({previewSummary.pkg.columns.length}):{" "}
                  <span dir="ltr" className="font-mono text-foreground">
                    {previewSummary.pkg.columns.join(" · ")}
                  </span>
                </span>
                {previewSummary.totalLines > previewSummary.previewLines.length && (
                  <span>
                    عرض أول {previewSummary.previewLines.length} أسطر من أصل{" "}
                    {previewSummary.totalLines}
                  </span>
                )}
              </div>
              <pre
                dir="ltr"
                className="max-h-28 overflow-x-auto rounded-xl border border-border/70 bg-card p-2.5 text-left font-mono text-[10px] leading-relaxed text-foreground"
              >
                {wpsRecords.length > 0
                  ? previewSummary.previewLines.join("\n")
                  : `${selectedTemplate.headerPrefix}${selectedTemplate.delimiter}${resolvedEstablishmentId || "ESTABLISHMENT"}${selectedTemplate.delimiter}${selectedTemplate.bankCode}`}
              </pre>
            </div>
          </div>
        </div>

        <DialogFooter className="mt-5 flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5 border-t border-border/60 pt-4">
          <div className="flex items-center gap-2 text-[11px]">
            {readiness.isReady ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>الملف جاهز للرفع إلى {selectedTemplate.nameAr} ومنصة مدد</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <span>أكمل متطلبات الجاهزية أعلاه قبل اعتماد التحميل البنكي</span>
              </span>
            )}
          </div>

          <div className="flex w-full sm:w-auto items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleOpenChange(false)}
              className="h-10 flex-1 sm:flex-none rounded-full px-5 text-xs font-bold"
            >
              إغلاق
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="saudi-bank-wps-download-btn"
              onClick={handleDownload}
              disabled={!run || details.length === 0}
              className="h-10 flex-1 sm:flex-none rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground gap-2"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>تحميل ملف البنك المعتمد (WPS / SIF)</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
