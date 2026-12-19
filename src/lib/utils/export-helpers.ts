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

// ============================================================================
// SAUDI BANK WPS TEMPLATES (7 MAJOR SAUDI BANKS) & MUDAD SALARY PARITY GUARD
// ============================================================================

export type SaudiWpsBankKey =
  | "alrajhi"
  | "snb"
  | "alinma"
  | "riyad"
  | "sab"
  | "anb"
  | "bsf";

export type SaudiWpsColumnKey =
  | "RECORD_TYPE"
  | "EMPLOYEE_ID_OR_IQAMA"
  | "IBAN"
  | "EMPLOYEE_NAME"
  | "BANK_CODE"
  | "SARIE_BANK_CODE"
  | "SWIFT_BIC"
  | "BASIC_SALARY"
  | "HOUSING_ALLOWANCE"
  | "OTHER_EARNINGS"
  | "DEDUCTIONS"
  | "NET_SALARY"
  | "BANK_REFERENCE"
  | "MUDAD_JUSTIFICATION_CODE"
  | "MUDAD_JUSTIFICATION_NOTE";

export interface MudadJustificationEntry {
  code: string;
  note?: string;
}

export type MudadJustificationMap = Record<string, MudadJustificationEntry>;

export interface SaudiBankWpsTemplate {
  key: SaudiWpsBankKey;
  bankCode: string;
  sarieCode: string;
  swiftBic: string;
  nameAr: string;
  nameEn: string;
  fileExtension: "txt" | "csv" | "sif";
  delimiter: "," | "|" | "\t";
  encoding: "UTF-8" | "WINDOWS-1256";
  headerPrefix: string;
  recordPrefix: string;
  requiresMolId: boolean;
  requiresBankReferenceColumn: boolean;
  maxBatchRecords: number;
  columns: readonly SaudiWpsColumnKey[];
  formatFileName: (establishmentId: string, salaryYearMonth: string) => string;
}

const STANDARD_MUDAD_WPS_COLUMNS: readonly SaudiWpsColumnKey[] = [
  "RECORD_TYPE",
  "EMPLOYEE_ID_OR_IQAMA",
  "IBAN",
  "EMPLOYEE_NAME",
  "BANK_CODE",
  "BASIC_SALARY",
  "HOUSING_ALLOWANCE",
  "OTHER_EARNINGS",
  "DEDUCTIONS",
  "NET_SALARY",
] as const;

const SARIE_BASIC_FIRST_WPS_COLUMNS: readonly SaudiWpsColumnKey[] = [
  "RECORD_TYPE",
  "EMPLOYEE_ID_OR_IQAMA",
  "IBAN",
  "EMPLOYEE_NAME",
  "SARIE_BANK_CODE",
  "BASIC_SALARY",
  "HOUSING_ALLOWANCE",
  "OTHER_EARNINGS",
  "DEDUCTIONS",
  "NET_SALARY",
] as const;

const SWIFT_BASIC_FIRST_WPS_COLUMNS: readonly SaudiWpsColumnKey[] = [
  "RECORD_TYPE",
  "EMPLOYEE_ID_OR_IQAMA",
  "IBAN",
  "EMPLOYEE_NAME",
  "SWIFT_BIC",
  "BASIC_SALARY",
  "HOUSING_ALLOWANCE",
  "OTHER_EARNINGS",
  "DEDUCTIONS",
  "NET_SALARY",
] as const;

const SWIFT_NET_FIRST_WPS_COLUMNS: readonly SaudiWpsColumnKey[] = [
  "RECORD_TYPE",
  "EMPLOYEE_ID_OR_IQAMA",
  "IBAN",
  "EMPLOYEE_NAME",
  "SWIFT_BIC",
  "NET_SALARY",
  "BASIC_SALARY",
  "HOUSING_ALLOWANCE",
  "OTHER_EARNINGS",
  "DEDUCTIONS",
] as const;

const BANK_CODE_NET_FIRST_WPS_COLUMNS: readonly SaudiWpsColumnKey[] = [
  "RECORD_TYPE",
  "EMPLOYEE_ID_OR_IQAMA",
  "IBAN",
  "EMPLOYEE_NAME",
  "BANK_CODE",
  "NET_SALARY",
  "BASIC_SALARY",
  "HOUSING_ALLOWANCE",
  "OTHER_EARNINGS",
  "DEDUCTIONS",
] as const;

export const SAUDI_BANK_WPS_TEMPLATES: Record<SaudiWpsBankKey, SaudiBankWpsTemplate> = {
  alrajhi: {
    key: "alrajhi",
    bankCode: "RJHI",
    sarieCode: "80",
    swiftBic: "RJHISARI",
    nameAr: "مصرف الراجحي",
    nameEn: "Al Rajhi Bank",
    fileExtension: "txt",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: true,
    maxBatchRecords: 20000,
    columns: SARIE_BASIC_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_RJHI_${estId}_${ym}.txt`,
  },
  snb: {
    key: "snb",
    bankCode: "NCBK",
    sarieCode: "10",
    swiftBic: "NCBKSAJE",
    nameAr: "البنك الأهلي السعودي (SNB)",
    nameEn: "Saudi National Bank (SNB)",
    fileExtension: "sif",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: true,
    maxBatchRecords: 25000,
    columns: SWIFT_BASIC_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_NCBK_${estId}_${ym}.sif`,
  },
  alinma: {
    key: "alinma",
    bankCode: "INMA",
    sarieCode: "05",
    swiftBic: "INMASARI",
    nameAr: "مصرف الإنماء",
    nameEn: "Alinma Bank",
    fileExtension: "csv",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: false,
    maxBatchRecords: 15000,
    columns: BANK_CODE_NET_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_INMA_${estId}_${ym}.csv`,
  },
  riyad: {
    key: "riyad",
    bankCode: "RIBL",
    sarieCode: "20",
    swiftBic: "RIBLSARI",
    nameAr: "بنك الرياض",
    nameEn: "Riyad Bank",
    fileExtension: "txt",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: true,
    maxBatchRecords: 20000,
    columns: STANDARD_MUDAD_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_RIBL_${estId}_${ym}.txt`,
  },
  sab: {
    key: "sab",
    bankCode: "SABB",
    sarieCode: "45",
    swiftBic: "SABBSARI",
    nameAr: "البنك السعودي الأول (SAB)",
    nameEn: "Saudi Awwal Bank (SAB)",
    fileExtension: "sif",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: true,
    maxBatchRecords: 20000,
    columns: SWIFT_NET_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_SABB_${estId}_${ym}.sif`,
  },
  anb: {
    key: "anb",
    bankCode: "ARNB",
    sarieCode: "30",
    swiftBic: "ARNBSARI",
    nameAr: "البنك العربي الوطني (ANB)",
    nameEn: "Arab National Bank (ANB)",
    fileExtension: "txt",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: false,
    maxBatchRecords: 15000,
    columns: SARIE_BASIC_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_ARNB_${estId}_${ym}.txt`,
  },
  bsf: {
    key: "bsf",
    bankCode: "BSFR",
    sarieCode: "55",
    swiftBic: "BSFRSARI",
    nameAr: "البنك السعودي الفرنسي (BSF)",
    nameEn: "Banque Saudi Fransi (BSF)",
    fileExtension: "csv",
    delimiter: ",",
    encoding: "UTF-8",
    headerPrefix: "SCR",
    recordPrefix: "EDR",
    requiresMolId: true,
    requiresBankReferenceColumn: true,
    maxBatchRecords: 15000,
    columns: BANK_CODE_NET_FIRST_WPS_COLUMNS,
    formatFileName: (estId, ym) => `WPS_BSFR_${estId}_${ym}.csv`,
  },
};

export interface SaudiBankWpsExportOptions
  extends Omit<WPSExportOptions, "employerBankCode"> {
  employerBankCode?: string;
  /** Optional Ministry of Labor (MOL) establishment ID if distinct from establishmentId. */
  molId?: string;
  /** Optional delimiter override; defaults to the bank template's configured delimiter. */
  delimiter?: SaudiBankWpsTemplate["delimiter"];
  /** Optional flag to emit a column-name header row between SCR and EDR records. */
  includeColumnHeader?: boolean;
  /** Optional map of employeeId / employeeNo / nationalId -> Mudad >20% drop justification. */
  mudadJustifications?: MudadJustificationMap;
}

export interface SaudiBankWpsBuildResult {
  content: string;
  fileName: string;
  bankKey: SaudiWpsBankKey;
  template: SaudiBankWpsTemplate;
  delimiter: SaudiBankWpsTemplate["delimiter"];
  molId: string;
  columns: SaudiWpsColumnKey[];
  recordCount: number;
  totalNet: number;
  mudadJustificationsCount: number;
  mudadJustifiedEmployeeIds: string[];
  mudadJustificationsApplied: MudadJustificationMap;
}

function escapeWpsField(
  value: string,
  delimiter: SaudiBankWpsTemplate["delimiter"],
): string {
  const sanitized =
    delimiter === "\t"
      ? value.replace(/[\r\n\t]+/g, " ")
      : value.replace(/[\r\n]+/g, " ");
  if (delimiter === "|") {
    return `"${sanitized.replace(/"/g, '""').replace(/\|/g, "/")}"`;
  }
  return `"${sanitized.replace(/"/g, '""')}"`;
}

function resolveRecordMudadJustification(
  record: WPSRecord,
  justifications?: MudadJustificationMap,
): MudadJustificationEntry | null {
  if (!justifications) return null;
  const candidateKeys = [
    record.employeeId,
    record.employeeNo,
    record.nationalIdOrIqama ?? undefined,
  ].filter((k): k is string => typeof k === "string" && k.trim().length > 0);

  for (const key of candidateKeys) {
    const entry = justifications[key];
    if (entry && typeof entry.code === "string" && entry.code.trim().length > 0) {
      return {
        code: entry.code.trim().toUpperCase(),
        note: typeof entry.note === "string" && entry.note.trim().length > 0
          ? entry.note.trim()
          : undefined,
      };
    }
  }
  return null;
}

/**
 * Builds a complete, bank-specific Saudi WPS export package honoring the target bank's
 * delimiter, prefix, column layout, MOL ID handling, bank reference column, and optional
 * Mudad >20% salary reduction justification codes.
 */
export function buildSaudiBankWPSPackage(
  bankKey: SaudiWpsBankKey,
  options: SaudiBankWpsExportOptions,
  mudadJustificationsParam?: MudadJustificationMap,
): SaudiBankWpsBuildResult {
  const template = SAUDI_BANK_WPS_TEMPLATES[bankKey];
  const delimiter = options.delimiter ?? template.delimiter;
  const employerCR = options.establishmentId;
  const resolvedMolId = options.molId?.trim() || employerCR;
  const resolvedBankCode = options.employerBankCode || template.bankCode;
  const resolvedPayrollMonth = options.salaryYearMonth;
  const records = options.records;
  const totalEmployees = records.length;
  const totalNet = records.reduce((sum, r) => sum + toSafeAmount(r.netSalary), 0);

  const mergedJustifications: MudadJustificationMap | undefined =
    options.mudadJustifications || mudadJustificationsParam
      ? {
          ...(options.mudadJustifications ?? {}),
          ...(mudadJustificationsParam ?? {}),
        }
      : undefined;

  const resolvedJustificationsPerRow = records.map((record) =>
    resolveRecordMudadJustification(record, mergedJustifications),
  );
  const mudadJustifiedEmployeeIds: string[] = [];
  const mudadJustificationsApplied: MudadJustificationMap = {};
  let hasAnyMudadNote = false;

  resolvedJustificationsPerRow.forEach((entry, index) => {
    if (entry) {
      const empKey = records[index].employeeId || records[index].employeeNo || String(index + 1);
      mudadJustifiedEmployeeIds.push(empKey);
      mudadJustificationsApplied[empKey] = entry;
      if (entry.note) {
        hasAnyMudadNote = true;
      }
    }
  });

  const hasAnyMudadJustification = mudadJustifiedEmployeeIds.length > 0;

  const effectiveColumns: SaudiWpsColumnKey[] = [...template.columns];
  if (
    template.requiresBankReferenceColumn &&
    !effectiveColumns.includes("BANK_REFERENCE")
  ) {
    effectiveColumns.push("BANK_REFERENCE");
  }
  if (
    hasAnyMudadJustification &&
    !effectiveColumns.includes("MUDAD_JUSTIFICATION_CODE")
  ) {
    effectiveColumns.push("MUDAD_JUSTIFICATION_CODE");
  }
  if (
    hasAnyMudadNote &&
    !effectiveColumns.includes("MUDAD_JUSTIFICATION_NOTE")
  ) {
    effectiveColumns.push("MUDAD_JUSTIFICATION_NOTE");
  }

  const creationDate = options.fileCreationDate.replace(/-/g, "");
  const creationTime = options.fileCreationTime.replace(/:/g, "").substring(0, 4);

  const headerFields = [
    template.headerPrefix,
    employerCR,
    resolvedBankCode,
    creationDate,
    creationTime,
    totalNet.toFixed(2),
    String(totalEmployees),
    resolvedPayrollMonth,
  ];
  if (
    template.requiresMolId &&
    options.molId &&
    options.molId.trim().length > 0 &&
    options.molId.trim() !== employerCR.trim()
  ) {
    headerFields.push(options.molId.trim());
  }

  const lines: string[] = [headerFields.join(delimiter)];

  if (options.includeColumnHeader) {
    lines.push(effectiveColumns.join(delimiter));
  }

  records.forEach((r, index) => {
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
    const seq = String(index + 1).padStart(4, "0");
    const bankReference = `${template.bankCode}-${resolvedPayrollMonth}-${seq}`;
    const justification = resolvedJustificationsPerRow[index];

    const rowValues = effectiveColumns.map((col) => {
      switch (col) {
        case "RECORD_TYPE":
          return template.recordPrefix;
        case "EMPLOYEE_ID_OR_IQAMA":
          return escapeWpsField(resolvedIdentifier, delimiter);
        case "IBAN":
          return escapeWpsField(r.iban, delimiter);
        case "EMPLOYEE_NAME":
          return escapeWpsField(r.employeeName, delimiter);
        case "BANK_CODE":
          return escapeWpsField(resolvedBankCode, delimiter);
        case "SARIE_BANK_CODE":
          return escapeWpsField(template.sarieCode, delimiter);
        case "SWIFT_BIC":
          return escapeWpsField(template.swiftBic, delimiter);
        case "BASIC_SALARY":
          return basicSalary.toFixed(2);
        case "HOUSING_ALLOWANCE":
          return housingAllowance.toFixed(2);
        case "OTHER_EARNINGS":
          return otherEarnings.toFixed(2);
        case "DEDUCTIONS":
          return deductions.toFixed(2);
        case "NET_SALARY":
          return netSalary.toFixed(2);
        case "BANK_REFERENCE":
          return escapeWpsField(bankReference, delimiter);
        case "MUDAD_JUSTIFICATION_CODE":
          return escapeWpsField(justification?.code ?? "", delimiter);
        case "MUDAD_JUSTIFICATION_NOTE":
          return escapeWpsField(justification?.note ?? "", delimiter);
        default:
          return "";
      }
    });

    lines.push(rowValues.join(delimiter));
  });

  const content = `${lines.join("\n")}\n`;
  const fileName = template.formatFileName(employerCR, resolvedPayrollMonth);

  return {
    content,
    fileName,
    bankKey,
    template,
    delimiter,
    molId: resolvedMolId,
    columns: effectiveColumns,
    recordCount: totalEmployees,
    totalNet,
    mudadJustificationsCount: mudadJustifiedEmployeeIds.length,
    mudadJustifiedEmployeeIds,
    mudadJustificationsApplied,
  };
}

export function buildSaudiBankWPSContent(
  bankKey: SaudiWpsBankKey,
  options: SaudiBankWpsExportOptions,
  mudadJustifications?: MudadJustificationMap,
): string {
  return buildSaudiBankWPSPackage(bankKey, options, mudadJustifications).content;
}

export const MUDAD_JUSTIFICATION_CODES = {
  UNPAID_LEAVE: "إجازة غير مدفوعة الأجر",
  ABSENCE_DEDUCTION: "خصم غياب أو تأخير",
  LOAN_INSTALLMENT: "قسط سلفة أو قرض موثق",
  DISCIPLINARY_PENALTY: "جزاء تأديبي وفق لائحة تنظيم العمل",
  MID_MONTH_JOIN_OR_EXIT: "التحاق أو إنهاء خدمة خلال الشهر",
  GOSI_OR_STATUTORY_ADJUSTMENT: "تسوية تأمينات اجتماعية أو استقطاع نظامي",
  COURT_GARNISHMENT: "استقطاع بأمر قضائي أو نفقة",
  MEDICAL_OR_SICK_LEAVE_REDUCTION: "تخفيض أجر إجازة مرضية (المادة 117)",
} as const;

export type MudadJustificationCode = keyof typeof MUDAD_JUSTIFICATION_CODES;

export interface MudadSalaryParityResult {
  valid: boolean;
  requiresJustification: boolean;
  hasValidJustification: boolean;
  contractedSalary: number;
  netPay: number;
  varianceAmount: number;
  dropPercent: number;
  justificationCode: MudadJustificationCode | null;
  status: "compliant" | "justified" | "blocked";
  messageAr: string;
}

/**
 * Validates Mudad WPS salary parity between contracted salary (GOSI/Qiwa) and actual net pay.
 * Flags any net pay drop strictly exceeding 20% and requires a valid Mudad justification code.
 */
export function validateMudadSalaryParity(
  contractedSalary: number,
  netPay: number,
  justificationCode?: string | null,
): MudadSalaryParityResult {
  const safeContracted =
    typeof contractedSalary === "number" && Number.isFinite(contractedSalary) && contractedSalary > 0
      ? contractedSalary
      : 0;
  const safeNet =
    typeof netPay === "number" && Number.isFinite(netPay) && netPay >= 0 ? netPay : 0;

  if (safeContracted <= 0) {
    return {
      valid: false,
      requiresJustification: false,
      hasValidJustification: false,
      contractedSalary: safeContracted,
      netPay: safeNet,
      varianceAmount: 0,
      dropPercent: 0,
      justificationCode: null,
      status: "blocked",
      messageAr: "الأجر المسجل في العقد يجب أن يكون أكبر من صفر لإجراء مطابقة مدد.",
    };
  }

  const varianceAmount = Math.round((safeNet - safeContracted) * 100) / 100;
  const rawDropPct =
    safeNet < safeContracted ? ((safeContracted - safeNet) / safeContracted) * 100 : 0;
  const dropPercent = Math.round(rawDropPct * 100) / 100;
  const requiresJustification = rawDropPct > 20;

  const normalizedCode =
    typeof justificationCode === "string" ? justificationCode.trim().toUpperCase() : "";
  const isValidCode =
    normalizedCode.length > 0 &&
    Object.prototype.hasOwnProperty.call(MUDAD_JUSTIFICATION_CODES, normalizedCode);
  const resolvedCode = isValidCode ? (normalizedCode as MudadJustificationCode) : null;

  if (!requiresJustification) {
    return {
      valid: true,
      requiresJustification: false,
      hasValidJustification: isValidCode,
      contractedSalary: safeContracted,
      netPay: safeNet,
      varianceAmount,
      dropPercent,
      justificationCode: resolvedCode,
      status: "compliant",
      messageAr: "صافي الراتب مطابق لضوابط منصة مدد (نسبة الانخفاض لا تتجاوز 20%).",
    };
  }

  if (resolvedCode) {
    return {
      valid: true,
      requiresJustification: true,
      hasValidJustification: true,
      contractedSalary: safeContracted,
      netPay: safeNet,
      varianceAmount,
      dropPercent,
      justificationCode: resolvedCode,
      status: "justified",
      messageAr: `انخفاض صافي الراتب بنسبة ${dropPercent}% مبرر برمز مدد المعتمد (${resolvedCode}: ${MUDAD_JUSTIFICATION_CODES[resolvedCode]}).`,
    };
  }

  return {
    valid: false,
    requiresJustification: true,
    hasValidJustification: false,
    contractedSalary: safeContracted,
    netPay: safeNet,
    varianceAmount,
    dropPercent,
    justificationCode: null,
    status: "blocked",
    messageAr: `تنبيه منصة مدد: انخفاض صافي الراتب بنسبة ${dropPercent}% يتجاوز الحد المسموح (20%) ويتطلب رمز تبرير معتمد.`,
  };
}
