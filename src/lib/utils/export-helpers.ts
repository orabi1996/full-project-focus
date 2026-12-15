// ============================================================================
// Data Export Utilities (CSV, Excel-compatible, WPS SIF generator)
// ============================================================================

import { toast } from "sonner";

export function formatCsvCell(value: unknown) {
  let cell =
    value === null || value === undefined
      ? ""
      : value instanceof Date
        ? value.toLocaleString()
        : String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(cell.trimStart())) cell = `'${cell}`;
  cell = cell.replace(/"/g, '""');
  return cell.search(/("|,|\n)/g) >= 0 ? `"${cell}"` : cell;
}

export function exportToCSV<T extends object>(filename: string, rows: T[]) {
  if (!rows || !rows.length) {
    toast.error("لا توجد بيانات متاحة للتصدير");
    return;
  }

  const separator = ",";
  const keys = Object.keys(rows[0]);
  const csvContent =
    "\uFEFF" + // UTF-8 BOM for Arabic support in Excel
    keys.join(separator) +
    "\n" +
    rows
      .map((row) => {
        const record = row as unknown as Record<string, unknown>;
        return keys.map((key) => formatCsvCell(record[key])).join(separator);
      })
      .join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `${filename}.csv`);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function escapeSifField(value: string) {
  return `"${value.replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`;
}

/**
 * Validates an IBAN using the ISO 13616 Mod-97-10 checksum algorithm.
 */
export function isValidIbanMod97(iban: string): boolean {
  if (typeof iban !== "string") return false;
  const normalized = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(normalized)) {
    return false;
  }

  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      remainder = (remainder * 100 + (code - 55)) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

/**
 * Generates Saudi Wage Protection System (WPS) SIF file format
 */
export interface WPSRecord {
  employeeId: string;
  employeeNo?: string;
  nationalIdOrIqama?: string | null;
  employeeName: string;
  iban: string;
  basicSalary: number;
  housingAllowance: number;
  otherEarnings?: number;
  otherAllowances?: number;
  bonusAmount?: number;
  deductions: number;
  netSalary: number;
}

export interface WPSExportOptions {
  establishmentId: string;
  employerBankCode: string;
  fileCreationDate: string;
  fileCreationTime: string;
  salaryYearMonth: string;
  records: WPSRecord[];
}

function toSafeAmount(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function buildWPSSIFContent(options: WPSExportOptions): string {
  const employerCR = options.establishmentId;
  const resolvedBankCode = options.employerBankCode;
  const resolvedPayrollMonth = options.salaryYearMonth;
  const records = options.records;
  const totalEmployees = records.length;
  const totalNet = records.reduce((sum, r) => sum + toSafeAmount(r.netSalary), 0);

  // Header Record: SCR,EmployerCR,BankCode,FileCreationDate,FileCreationTime,TotalSalary,TotalRecords,PayrollMonth
  const creationDate = options.fileCreationDate.replace(/-/g, "");
  const creationTime = options.fileCreationTime.replace(/:/g, "").substring(0, 4);

  let sif = `SCR,${employerCR},${resolvedBankCode},${creationDate},${creationTime},${totalNet.toFixed(2)},${totalEmployees},${resolvedPayrollMonth}\n`;

  // Employee Records: EDR,EmployeeIdentifier,IBAN,EmployeeName,Basic,Housing,Other,Deductions,Net
  records.forEach((r) => {
    const resolvedIdentifier =
      (typeof r.nationalIdOrIqama === "string" && r.nationalIdOrIqama.trim()) ||
      (typeof r.employeeNo === "string" && r.employeeNo.trim()) ||
      (typeof r.employeeId === "string" && r.employeeId.trim()) ||
      "";
    const basicSalary = toSafeAmount(r.basicSalary);
    const housingAllowance = toSafeAmount(r.housingAllowance);
    const otherEarnings =
      toSafeAmount(r.otherEarnings) +
      toSafeAmount(r.otherAllowances) +
      toSafeAmount(r.bonusAmount);
    const deductions = toSafeAmount(r.deductions);
    const netSalary = toSafeAmount(r.netSalary);

    sif += `EDR,${escapeSifField(resolvedIdentifier)},${escapeSifField(r.iban)},${escapeSifField(r.employeeName)},${basicSalary.toFixed(2)},${housingAllowance.toFixed(2)},${otherEarnings.toFixed(2)},${deductions.toFixed(2)},${netSalary.toFixed(2)}\n`;
  });

  return sif;
}

export function generateWPSSIFFile(options: WPSExportOptions): void;
export function generateWPSSIFFile(
  employerCR: string,
  bankCode: string,
  payrollMonth: string,
  records: WPSRecord[],
): void;
export function generateWPSSIFFile(
  employerOrOptions: string | WPSExportOptions,
  bankCode?: string,
  payrollMonth?: string,
  legacyRecords?: WPSRecord[],
) {
  const options =
    typeof employerOrOptions === "string"
      ? {
          establishmentId: employerOrOptions,
          employerBankCode: bankCode ?? "",
          fileCreationDate: new Date().toISOString().split("T")[0],
          fileCreationTime: new Date()
            .toTimeString()
            .split(" ")[0]
            .replace(/:/g, "")
            .substring(0, 4),
          salaryYearMonth: payrollMonth ?? "",
          records: legacyRecords ?? [],
        }
      : employerOrOptions;
  const employerCR = options.establishmentId;
  const resolvedPayrollMonth = options.salaryYearMonth;
  const sif = buildWPSSIFContent(options);

  const blob = new Blob([sif], { type: "text/plain;charset=utf-8;" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", `WPS_${employerCR}_${resolvedPayrollMonth}.sif`);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
