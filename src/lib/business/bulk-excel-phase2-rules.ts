/**
 * Pure validation, normalization, and template rules for Phase 2 Bulk Excel HR modules:
 * - leave_balances (رفع أرصدة الإجازات)
 * - loans (رفع السلف والقروض)
 *
 * Shared between browser Excel preview/template export and server-side import.
 */
import {
  parseBulkDate,
  toAsciiDigits,
  type BulkColumnDef,
  type BulkExcelMode,
  type BulkRowError,
  type BulkValidRow,
  type BulkValidationResult,
} from "./bulk-excel-modules-rules";

export type {
  BulkColumnDef,
  BulkExcelMode,
  BulkRowError,
  BulkValidRow,
  BulkValidationResult,
};

export type BulkExcelPhase2ModuleId = "leave_balances" | "loans";

export interface BulkPhase2ModuleMeta {
  id: BulkExcelPhase2ModuleId;
  titleAr: string;
  shortLabelAr: string;
  subtitleAr: string;
  sheetName: string;
  fileName: string;
  failedFileName: string;
  supportsUpsert: boolean;
  columns: readonly BulkColumnDef[];
}

export const BULK_PHASE2_MODULES: Record<BulkExcelPhase2ModuleId, BulkPhase2ModuleMeta> = {
  leave_balances: {
    id: "leave_balances",
    titleAr: "رفع أرصدة الإجازات",
    shortLabelAr: "أرصدة الإجازات",
    subtitleAr:
      "رفع وتحديث أرصدة الإجازات المستحقة والمستخدمة والمرحّلة للموظفين حسب نوع الإجازة والسنة عبر Excel",
    sheetName: "أرصدة الإجازات",
    fileName: "نموذج_أرصدة_الإجازات.xlsx",
    failedFileName: "صفوف_أرصدة_الإجازات_المرفوضة.xlsx",
    supportsUpsert: true,
    columns: [
      {
        key: "employee_no",
        ar: "الرقم الوظيفي",
        required: true,
        aliases: ["رقم الموظف", "employeeNo"],
        example: "EMP-001",
        hint: "يجب أن يطابق الرقم الوظيفي المسجل للموظف في المنشأة",
      },
      {
        key: "leave_type_code",
        ar: "رمز نوع الإجازة",
        required: true,
        aliases: [
          "نوع الإجازة",
          "نوع الاجازة",
          "رمز الإجازة",
          "رمز الاجازة",
          "كود الإجازة",
          "كود الاجازة",
          "leave_type",
          "leaveType",
          "leaveTypeCode",
        ],
        example: "ANNUAL",
        hint: "رمز نوع الإجازة (مثل ANNUAL أو SICK) أو اسمه بالعربية كما هو معرف في المنشأة",
      },
      {
        key: "year",
        ar: "السنة",
        required: true,
        aliases: ["السنة الميلادية", "العام", "عام", "سنة الرصيد", "leave_year"],
        example: "2026",
        hint: "سنة الرصيد الميلادية بصيغة YYYY مثل 2026",
      },
      {
        key: "entitled_days",
        ar: "الرصيد المستحق بالأيام",
        required: true,
        aliases: [
          "الرصيد المستحق",
          "المستحق",
          "الاستحقاق السنوي",
          "أيام الاستحقاق",
          "annual_entitlement",
          "accrued_days",
          "entitledDays",
        ],
        example: "30",
        hint: "إجمالي الأيام المستحقة للسنة (قيمة رقمية غير سالبة)",
      },
      {
        key: "used_days",
        ar: "الأيام المستخدمة",
        aliases: ["المستخدم", "المستخدمة", "أيام مستخدمة", "ايام مستخدمة", "usedDays"],
        example: "5",
        hint: "عدد الأيام المستهلكة خلال السنة (افتراضي 0)",
      },
      {
        key: "carried_over_days",
        ar: "الرصيد المرحّل",
        aliases: [
          "الرصيد المرحل",
          "المرحّل",
          "المرحل",
          "أيام مرحلة",
          "ايام مرحلة",
          "carriedOverDays",
        ],
        example: "4",
        hint: "الأيام المرحّلة من السنة السابقة (افتراضي 0)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "رصيد افتتاحي لعام 2026",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },

  loans: {
    id: "loans",
    titleAr: "رفع السلف والقروض",
    shortLabelAr: "السلف والقروض",
    subtitleAr:
      "رفع السلف الشخصية وسلف السكن والسيارة والطوارئ وجداول الأقساط الشهرية للموظفين دفعة واحدة عبر Excel",
    sheetName: "السلف والقروض",
    fileName: "نموذج_السلف_والقروض.xlsx",
    failedFileName: "صفوف_السلف_والقروض_المرفوضة.xlsx",
    supportsUpsert: false,
    columns: [
      {
        key: "employee_no",
        ar: "الرقم الوظيفي",
        required: true,
        aliases: ["رقم الموظف", "employeeNo"],
        example: "EMP-001",
        hint: "يجب أن يطابق الرقم الوظيفي المسجل للموظف في المنشأة",
      },
      {
        key: "loan_type",
        ar: "نوع السلفة",
        aliases: ["السلفة", "نوع القرض", "القرض", "loanType"],
        example: "شخصية",
        hint: "شخصية (personal_advance) / سكن (housing_advance) / سيارة (car_loan) / طوارئ (emergency_loan)",
      },
      {
        key: "amount",
        ar: "إجمالي مبلغ السلفة",
        required: true,
        aliases: [
          "مبلغ السلفة",
          "المبلغ",
          "قيمة السلفة",
          "مبلغ القرض",
          "principal_amount",
          "principalAmount",
        ],
        example: "12000",
        hint: "قيمة رقمية موجبة أكبر من صفر",
      },
      {
        key: "installments_count",
        ar: "عدد الأقساط",
        required: true,
        aliases: [
          "الأقساط",
          "الاقساط",
          "عدد الاقساط",
          "total_installments",
          "installments_total",
          "installmentsCount",
        ],
        example: "12",
        hint: "عدد الأقساط الشهرية (عدد صحيح أكبر من أو يساوي 1)",
      },
      {
        key: "monthly_installment",
        ar: "القسط الشهري",
        aliases: [
          "قيمة القسط",
          "مبلغ القسط",
          "القسط",
          "installment_amount",
          "monthlyInstallment",
        ],
        example: "1000",
        hint: "يُحسب تلقائياً (إجمالي مبلغ السلفة ÷ عدد الأقساط) إن تُرك فارغاً",
      },
      {
        key: "start_date",
        ar: "تاريخ بداية الاستقطاع",
        required: true,
        aliases: ["بداية الاستقطاع", "تاريخ البداية", "تاريخ السلفة", "startDate"],
        example: "2026-06-01",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "remaining_amount",
        ar: "المبلغ المتبقي",
        aliases: [
          "المتبقي",
          "الرصيد المتبقي",
          "remaining_balance",
          "outstanding_amount",
          "remainingAmount",
        ],
        example: "12000",
        hint: "افتراضي يساوي إجمالي مبلغ السلفة (ويساوي 0 تلقائياً للحالة مسددة عند تركه فارغاً)",
      },
      {
        key: "status",
        ar: "الحالة",
        aliases: ["حالة السلفة", "حالة القرض"],
        example: "active",
        hint: "سارية (active) / معتمدة (approved) / معلقة (pending) / مسددة (paid)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة", "السبب", "سبب السلفة", "reason"],
        example: "سلفة شخصية معتمدة",
        hint: "ملاحظات أو سبب السلفة (اختياري)",
      },
    ],
  },
};

export const BULK_PHASE2_MODULE_IDS: readonly BulkExcelPhase2ModuleId[] = [
  "leave_balances",
  "loans",
];

// ── Lookup & Normalization Helpers ──────────────────────────────────────────

const PHASE2_DATE_KEYS = new Set(["start_date"]);

function normalizeHeaderToken(header: string): string {
  return header
    .trim()
    .replace(/\s*\*+$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const PHASE2_HEADER_MAPS: Record<BulkExcelPhase2ModuleId, Map<string, string>> = (() => {
  const maps = {} as Record<BulkExcelPhase2ModuleId, Map<string, string>>;
  for (const moduleId of BULK_PHASE2_MODULE_IDS) {
    const map = new Map<string, string>();
    for (const col of BULK_PHASE2_MODULES[moduleId].columns) {
      map.set(normalizeHeaderToken(col.key), col.key);
      map.set(normalizeHeaderToken(col.ar), col.key);
      for (const alias of col.aliases ?? []) {
        map.set(normalizeHeaderToken(alias), col.key);
      }
    }
    maps[moduleId] = map;
  }
  return maps;
})();

function cleanStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return toAsciiDigits(String(v)).trim();
}

function cleanEnumKey(v: unknown): string {
  return cleanStr(v).replace(/\s+/g, " ").toLowerCase();
}

function parseNumeric(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = cleanStr(v)
    .replace(/٫/g, ".")
    .replace(/[,٬\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function roundMoney(value: number): number {
  const factor = 100;
  const correction = Math.sign(value) * Number.EPSILON * Math.max(1, Math.abs(value));
  return Math.round((value + correction) * factor) / factor;
}

// ── Enum Dictionaries (Arabic & English) ────────────────────────────────────

const LOAN_TYPE_MAP: Record<string, string> = {
  personal_advance: "personal_advance",
  personal: "personal_advance",
  advance: "personal_advance",
  "personal loan": "personal_advance",
  "salary advance": "personal_advance",
  شخصية: "personal_advance",
  شخصيه: "personal_advance",
  شخصي: "personal_advance",
  "سلفة شخصية": "personal_advance",
  "سلفه شخصيه": "personal_advance",
  "سلفة راتب": "personal_advance",
  "سلفة على الراتب": "personal_advance",
  housing_advance: "housing_advance",
  housing_loan: "housing_advance",
  housing: "housing_advance",
  "housing loan": "housing_advance",
  سكن: "housing_advance",
  سكنية: "housing_advance",
  سكنيه: "housing_advance",
  إسكان: "housing_advance",
  اسكان: "housing_advance",
  "سلفة سكن": "housing_advance",
  "سلفه سكن": "housing_advance",
  "قرض سكن": "housing_advance",
  "بدل سكن": "housing_advance",
  car_loan: "car_loan",
  car: "car_loan",
  vehicle: "car_loan",
  "car loan": "car_loan",
  سيارة: "car_loan",
  سياره: "car_loan",
  "سلفة سيارة": "car_loan",
  "سلفه سياره": "car_loan",
  "قرض سيارة": "car_loan",
  "قرض سياره": "car_loan",
  emergency_loan: "emergency_loan",
  emergency: "emergency_loan",
  "emergency loan": "emergency_loan",
  طوارئ: "emergency_loan",
  طارئة: "emergency_loan",
  طارئه: "emergency_loan",
  "سلفة طوارئ": "emergency_loan",
  "سلفه طوارئ": "emergency_loan",
  general: "general",
  other: "general",
  عامة: "general",
  عامه: "general",
  عام: "general",
  أخرى: "general",
  اخرى: "general",
};

const LOAN_STATUS_MAP: Record<string, "active" | "approved" | "pending" | "paid"> = {
  active: "active",
  نشط: "active",
  نشطة: "active",
  نشطه: "active",
  ساري: "active",
  سارية: "active",
  ساريه: "active",
  فعال: "active",
  فعالة: "active",
  approved: "approved",
  معتمد: "approved",
  معتمدة: "approved",
  معتمده: "approved",
  موافق: "approved",
  "موافق عليه": "approved",
  pending: "pending",
  pending_approval: "pending",
  معلق: "pending",
  معلقة: "pending",
  معلقه: "pending",
  "قيد الانتظار": "pending",
  "قيد الاعتماد": "pending",
  "بانتظار الاعتماد": "pending",
  paid: "paid",
  closed: "paid",
  settled: "paid",
  مسدد: "paid",
  مسددة: "paid",
  مسدده: "paid",
  مدفوع: "paid",
  مدفوعة: "paid",
  مغلق: "paid",
  مغلقة: "paid",
  مكتمل: "paid",
  مكتملة: "paid",
};

function lookupEnum<T extends string>(dict: Record<string, T>, raw: unknown): T | null {
  const key = cleanEnumKey(raw);
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null;
}

// ── Public Row Normalization & Template Builders ────────────────────────────

/**
 * Normalize a raw Excel/CSV row for a Phase 2 module:
 * - Maps Arabic headers (with or without trailing " *"), aliases, and canonical English keys
 * - Converts Arabic/Hindi numerals to ASCII digits
 * - Converts Excel serial dates / Date objects to YYYY-MM-DD for date columns
 * - Preserves `__sheetRow` if present
 */
export function normalizePhase2Row(
  moduleId: BulkExcelPhase2ModuleId,
  rawRow: Record<string, unknown>,
): Record<string, unknown> {
  const headerMap = PHASE2_HEADER_MAPS[moduleId];
  const out: Record<string, unknown> = {};

  if (
    typeof rawRow.__sheetRow === "number" &&
    Number.isSafeInteger(rawRow.__sheetRow) &&
    rawRow.__sheetRow >= 2
  ) {
    out.__sheetRow = rawRow.__sheetRow;
  }

  for (const [rawKey, rawVal] of Object.entries(rawRow)) {
    if (rawKey === "__sheetRow" || rawKey === "__rowNum__") continue;
    const canonical = headerMap.get(normalizeHeaderToken(rawKey));
    if (!canonical) continue;

    if (rawVal === null || rawVal === undefined || rawVal === "") {
      if (!(canonical in out)) out[canonical] = "";
      continue;
    }

    if (PHASE2_DATE_KEYS.has(canonical)) {
      const parsed = parseBulkDate(rawVal);
      out[canonical] = parsed ?? cleanStr(rawVal);
      continue;
    }

    if (typeof rawVal === "number") {
      out[canonical] = rawVal;
      continue;
    }

    out[canonical] = cleanStr(rawVal);
  }

  return out;
}

export function buildPhase2TemplateHeaders(moduleId: BulkExcelPhase2ModuleId): string[] {
  return BULK_PHASE2_MODULES[moduleId].columns.map((c) => (c.required ? `${c.ar} *` : c.ar));
}

export function buildPhase2ExampleRow(moduleId: BulkExcelPhase2ModuleId): string[] {
  return BULK_PHASE2_MODULES[moduleId].columns.map((c) => c.example);
}

// ── Row Validation Engine ───────────────────────────────────────────────────

export function validatePhase2Rows(
  moduleId: BulkExcelPhase2ModuleId,
  rows: Record<string, unknown>[],
): BulkValidationResult {
  const valid: BulkValidRow[] = [];
  const errors: BulkRowError[] = [];

  rows.forEach((raw, idx) => {
    const row =
      typeof raw?.__sheetRow === "number" &&
      Number.isSafeInteger(raw.__sheetRow) &&
      raw.__sheetRow >= 2
        ? raw.__sheetRow
        : idx + 2;

    const norm = normalizePhase2Row(moduleId, raw ?? {});
    const problems: string[] = [];
    const employeeNo = cleanStr(norm.employee_no);

    if (!employeeNo) {
      problems.push("الرقم الوظيفي مطلوب");
    }

    if (moduleId === "leave_balances") {
      const leaveTypeCode = cleanStr(norm.leave_type_code).replace(/\s+/g, " ");
      const yearNum = parseNumeric(norm.year);
      const entitledDays = parseNumeric(norm.entitled_days);
      const rawUsed = cleanStr(norm.used_days);
      const usedDays = rawUsed ? parseNumeric(norm.used_days) : 0;
      const rawCarried = cleanStr(norm.carried_over_days);
      const carriedOverDays = rawCarried ? parseNumeric(norm.carried_over_days) : 0;
      const notes = cleanStr(norm.notes) || null;

      if (!leaveTypeCode) {
        problems.push("رمز نوع الإجازة مطلوب");
      }
      if (yearNum === null || !Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) {
        problems.push("السنة مطلوبة ويجب أن تكون سنة ميلادية صحيحة (بين 2000 و 2100)");
      }
      if (entitledDays === null || entitledDays < 0 || entitledDays > 366) {
        problems.push("الرصيد المستحق بالأيام مطلوب ويجب أن يكون رقماً بين 0 و 366");
      }
      if (usedDays === null || usedDays < 0 || usedDays > 366) {
        problems.push("الأيام المستخدمة يجب أن تكون رقماً غير سالب (بين 0 و 366)");
      }
      if (carriedOverDays === null || carriedOverDays < 0 || carriedOverDays > 366) {
        problems.push("الرصيد المرحّل يجب أن يكون رقماً غير سالب (بين 0 و 366)");
      }

      if (problems.length > 0) {
        errors.push({ row, message: problems.join("، ") });
        return;
      }

      valid.push({
        row,
        employeeNo,
        record: {
          employee_no: employeeNo,
          leave_type_code: leaveTypeCode,
          year: yearNum!,
          entitled_days: roundMoney(entitledDays!),
          used_days: roundMoney(usedDays!),
          carried_over_days: roundMoney(carriedOverDays!),
          notes,
        },
      });
      return;
    }

    // moduleId === "loans"
    const rawLoanType = cleanStr(norm.loan_type);
    const loanType = rawLoanType ? lookupEnum(LOAN_TYPE_MAP, rawLoanType) : "personal_advance";
    const amount = parseNumeric(norm.amount);
    const installmentsCount = parseNumeric(norm.installments_count);
    const rawMonthly = cleanStr(norm.monthly_installment);
    const parsedMonthly = rawMonthly ? parseNumeric(norm.monthly_installment) : null;
    const startDate = parseBulkDate(norm.start_date);
    const rawStatus = cleanStr(norm.status);
    const status = rawStatus ? lookupEnum(LOAN_STATUS_MAP, rawStatus) : "active";
    const rawRemaining = cleanStr(norm.remaining_amount);
    const parsedRemaining = rawRemaining ? parseNumeric(norm.remaining_amount) : null;
    const notes = cleanStr(norm.notes) || null;

    if (rawLoanType && !loanType) {
      problems.push("نوع السلفة غير معروف (المتاح: شخصية، سكن، سيارة، طوارئ)");
    }
    if (amount === null || amount <= 0) {
      problems.push("إجمالي مبلغ السلفة مطلوب ويجب أن يكون رقماً موجباً أكبر من صفر");
    }
    if (
      installmentsCount === null ||
      !Number.isInteger(installmentsCount) ||
      installmentsCount < 1 ||
      installmentsCount > 360
    ) {
      problems.push("عدد الأقساط مطلوب ويجب أن يكون عدداً صحيحاً بين 1 و 360");
    }
    if (rawMonthly) {
      if (parsedMonthly === null || parsedMonthly <= 0) {
        problems.push("القسط الشهري يجب أن يكون رقماً موجباً أكبر من صفر");
      } else if (amount !== null && amount > 0 && parsedMonthly > amount) {
        problems.push("القسط الشهري لا يمكن أن يتجاوز إجمالي مبلغ السلفة");
      }
    }
    if (!startDate) {
      problems.push("تاريخ بداية الاستقطاع مطلوب وبصيغة صحيحة (YYYY-MM-DD)");
    }
    if (rawStatus && !status) {
      problems.push("حالة السلفة غير معروفة (المتاح: active، approved، pending، paid)");
    }
    if (rawRemaining) {
      if (parsedRemaining === null || parsedRemaining < 0) {
        problems.push("المبلغ المتبقي يجب أن يكون رقماً غير سالب");
      } else if (amount !== null && amount > 0 && parsedRemaining > amount) {
        problems.push("المبلغ المتبقي لا يمكن أن يتجاوز إجمالي مبلغ السلفة");
      }
    }

    if (problems.length > 0) {
      errors.push({ row, message: problems.join("، ") });
      return;
    }

    const cleanAmount = roundMoney(amount!);
    const cleanInstallments = installmentsCount!;
    const cleanMonthly = rawMonthly
      ? roundMoney(parsedMonthly!)
      : roundMoney(cleanAmount / cleanInstallments);
    const cleanStatus = status!;
    const cleanRemaining = rawRemaining
      ? roundMoney(parsedRemaining!)
      : cleanStatus === "paid"
        ? 0
        : cleanAmount;

    valid.push({
      row,
      employeeNo,
      record: {
        employee_no: employeeNo,
        loan_type: loanType!,
        amount: cleanAmount,
        installments_count: cleanInstallments,
        monthly_installment: cleanMonthly,
        start_date: startDate!,
        remaining_amount: cleanRemaining,
        status: cleanStatus,
        notes,
      },
    });
  });

  return { valid, errors };
}
