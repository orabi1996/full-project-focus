/**
 * Pure validation, normalization, and template rules for the 5 Bulk Excel HR modules:
 * earnings, deductions, contracts, bank_accounts, and dependents.
 * Shared between browser Excel preview/template export and server-side import.
 */

export type BulkExcelModuleId =
  | "earnings"
  | "deductions"
  | "contracts"
  | "bank_accounts"
  | "dependents";

export type BulkExcelMode = "insert" | "upsert";

export interface BulkColumnDef {
  key: string;
  ar: string;
  required?: boolean;
  aliases?: string[];
  example: string;
  hint?: string;
}

export interface BulkModuleMeta {
  id: BulkExcelModuleId;
  titleAr: string;
  shortLabelAr: string;
  subtitleAr: string;
  sheetName: string;
  fileName: string;
  failedFileName: string;
  supportsUpsert: boolean;
  columns: readonly BulkColumnDef[];
}

export interface BulkValidRow {
  row: number;
  employeeNo: string;
  record: Record<string, unknown>;
}

export interface BulkRowError {
  row: number;
  message: string;
}

export interface BulkValidationResult {
  valid: BulkValidRow[];
  errors: BulkRowError[];
}

export const BULK_EXCEL_MODULES: Record<BulkExcelModuleId, BulkModuleMeta> = {
  earnings: {
    id: "earnings",
    titleAr: "إضافة استحقاق",
    shortLabelAr: "الاستحقاقات",
    subtitleAr: "رفع البدلات والمكافآت والعمولات والعمل الإضافي للموظفين دفعة واحدة عبر Excel",
    sheetName: "الاستحقاقات",
    fileName: "نموذج_إضافة_الاستحقاقات.xlsx",
    failedFileName: "صفوف_الاستحقاقات_المرفوضة.xlsx",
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
        key: "title_ar",
        ar: "مسمى الاستحقاق",
        required: true,
        aliases: ["الاستحقاق", "الوصف", "title"],
        example: "بدل سكن إضافي",
        hint: "اسم الاستحقاق الظاهر في كشف الراتب",
      },
      {
        key: "amount",
        ar: "المبلغ",
        required: true,
        aliases: ["القيمة", "مبلغ الاستحقاق"],
        example: "1500",
        hint: "قيمة رقمية موجبة أكبر من صفر",
      },
      {
        key: "category",
        ar: "التصنيف",
        aliases: ["نوع الاستحقاق"],
        example: "allowance",
        hint: "بدل (allowance) / مكافأة (bonus) / عمولة (commission) / إضافي (overtime) / أخرى (other)",
      },
      {
        key: "recurrence",
        ar: "التكرار",
        aliases: ["نوع التكرار"],
        example: "one_time",
        hint: "مرة واحدة (one_time) أو شهري (monthly)",
      },
      {
        key: "effective_date",
        ar: "تاريخ الاستحقاق",
        required: true,
        aliases: ["التاريخ", "تاريخ السريان"],
        example: "2026-12-01",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "payroll_month",
        ar: "شهر المسير",
        aliases: ["الشهر", "YYYY-MM"],
        example: "2026-12",
        hint: "صيغة YYYY-MM (يُستنتج تلقائياً من تاريخ الاستحقاق عند تركه فارغاً)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "حافز أداء ربع سنوي",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },

  deductions: {
    id: "deductions",
    titleAr: "إضافة استقطاع",
    shortLabelAr: "الاستقطاعات",
    subtitleAr: "رفع الخصومات والجزاءات وأقساط السلف والتأمينات للموظفين دفعة واحدة عبر Excel",
    sheetName: "الاستقطاعات",
    fileName: "نموذج_إضافة_الاستقطاعات.xlsx",
    failedFileName: "صفوف_الاستقطاعات_المرفوضة.xlsx",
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
        key: "title_ar",
        ar: "مسمى الاستقطاع",
        required: true,
        aliases: ["الاستقطاع", "الخصم", "سبب الخصم", "الوصف", "title"],
        example: "خصم غياب بدون عذر",
        hint: "اسم الاستقطاع الظاهر في كشف الراتب",
      },
      {
        key: "amount",
        ar: "المبلغ",
        required: true,
        aliases: ["القيمة", "مبلغ الاستقطاع", "مبلغ الخصم"],
        example: "350",
        hint: "قيمة رقمية موجبة أكبر من صفر",
      },
      {
        key: "category",
        ar: "التصنيف",
        aliases: ["نوع الاستقطاع", "نوع الخصم"],
        example: "absence",
        hint: "غياب (absence) / جزاء (penalty) / قسط سلفة (loan_installment) / تأمينات (social_insurance) / أخرى (other)",
      },
      {
        key: "recurrence",
        ar: "التكرار",
        aliases: ["نوع التكرار"],
        example: "one_time",
        hint: "مرة واحدة (one_time) أو شهري (monthly)",
      },
      {
        key: "effective_date",
        ar: "تاريخ الاستقطاع",
        required: true,
        aliases: ["التاريخ", "تاريخ الخصم", "تاريخ السريان"],
        example: "2026-12-01",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "payroll_month",
        ar: "شهر المسير",
        aliases: ["الشهر", "YYYY-MM"],
        example: "2026-12",
        hint: "صيغة YYYY-MM (يُستنتج تلقائياً من تاريخ الاستقطاع عند تركه فارغاً)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "اعتماد الموارد البشرية",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },

  contracts: {
    id: "contracts",
    titleAr: "إضافة وتحديث العقود",
    shortLabelAr: "العقود",
    subtitleAr: "إضافة عقود العمل وتحديث الرواتب والبدلات وفترات التجربة وأرقام قوى جماعياً",
    sheetName: "العقود",
    fileName: "نموذج_إضافة_وتحديث_العقود.xlsx",
    failedFileName: "صفوف_العقود_المرفوضة.xlsx",
    supportsUpsert: true,
    columns: [
      {
        key: "employee_no",
        ar: "الرقم الوظيفي",
        required: true,
        aliases: ["رقم الموظف", "employeeNo"],
        example: "EMP-001",
        hint: "الرقم الوظيفي للموظف المسجل في المنشأة",
      },
      {
        key: "contract_type",
        ar: "نوع العقد",
        required: true,
        aliases: ["العقد"],
        example: "full_time",
        hint: "دوام كامل (full_time) / دوام جزئي (part_time) / متعاقد (contractor) / موسمي (seasonal) / تدريب (internship)",
      },
      {
        key: "contract_start_date",
        ar: "تاريخ بداية العقد",
        required: true,
        aliases: ["بداية العقد", "تاريخ التعيين", "start_date"],
        example: "2026-01-01",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "contract_end_date",
        ar: "تاريخ نهاية العقد",
        aliases: ["نهاية العقد", "end_date"],
        example: "2027-01-01",
        hint: "صيغة YYYY-MM-DD (اختياري للعقود غير المحددة)",
      },
      {
        key: "probation_end_date",
        ar: "نهاية فترة التجربة",
        aliases: ["فترة التجربة", "تاريخ نهاية فترة التجربة"],
        example: "2026-04-01",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "qiwa_contract_no",
        ar: "رقم عقد قوى",
        aliases: ["رقم قوى", "عقد قوى", "رقم العقد"],
        example: "QW-2026-99102",
        hint: "رقم توثيق العقد في منصة قوى",
      },
      {
        key: "basic_salary",
        ar: "الراتب الأساسي",
        required: true,
        aliases: ["الأساسي", "الاساسي"],
        example: "8000",
        hint: "قيمة رقمية موجبة أكبر من صفر",
      },
      {
        key: "housing_allowance",
        ar: "بدل السكن",
        aliases: ["السكن"],
        example: "2000",
        hint: "قيمة رقمية غير سالبة (افتراضي 0)",
      },
      {
        key: "transport_allowance",
        ar: "بدل النقل",
        aliases: ["النقل", "بدل المواصلات"],
        example: "800",
        hint: "قيمة رقمية غير سالبة (افتراضي 0)",
      },
      {
        key: "other_allowances",
        ar: "بدلات أخرى",
        aliases: ["بدلات اخرى"],
        example: "0",
        hint: "قيمة رقمية غير سالبة (افتراضي 0)",
      },
      {
        key: "work_type",
        ar: "بيئة العمل",
        aliases: ["نمط العمل", "نوع العمل"],
        example: "on_site",
        hint: "حضوري (on_site) / هجين (hybrid) / عن بعد (remote)",
      },
      {
        key: "status",
        ar: "حالة العقد",
        aliases: ["الحالة"],
        example: "active",
        hint: "نشط (active) / مسودة (draft) / منتهي (expired) / ملغي (terminated)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "عقد محدد المدة سنة",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },

  bank_accounts: {
    id: "bank_accounts",
    titleAr: "إضافة الحسابات البنكية",
    shortLabelAr: "الحسابات البنكية",
    subtitleAr: "إضافة وتحديث الحسابات البنكية وأرقام الآيبان (IBAN) ورموز حماية الأجور (WPS) للموظفين",
    sheetName: "الحسابات البنكية",
    fileName: "نموذج_الحسابات_البنكية.xlsx",
    failedFileName: "صفوف_الحسابات_البنكية_المرفوضة.xlsx",
    supportsUpsert: true,
    columns: [
      {
        key: "employee_no",
        ar: "الرقم الوظيفي",
        required: true,
        aliases: ["رقم الموظف", "employeeNo"],
        example: "EMP-001",
        hint: "الرقم الوظيفي للموظف المسجل في المنشأة",
      },
      {
        key: "bank_name",
        ar: "اسم البنك",
        required: true,
        aliases: ["البنك", "المصرف"],
        example: "مصرف الراجحي",
        hint: "الاسم الرسمي للبنك أو المصرف",
      },
      {
        key: "iban",
        ar: "رقم الآيبان (IBAN)",
        required: true,
        aliases: ["الآيبان", "الايبان", "IBAN", "رقم الآيبان", "رقم الايبان"],
        example: "SA0380000000608010167519",
        hint: "يُفحص وفق معيار ISO 13616 (Mod-97) وطول 24 خانة للحسابات السعودية SA",
      },
      {
        key: "bank_code",
        ar: "رمز البنك (WPS)",
        aliases: ["كود البنك", "رمز البنك", "WPS"],
        example: "RJHI",
        hint: "رمز البنك المعتمد في ملفات حماية الأجور (WPS)",
      },
      {
        key: "account_holder_name",
        ar: "اسم صاحب الحساب",
        aliases: ["صاحب الحساب", "اسم المستفيد"],
        example: "أحمد محمد العتيبي",
        hint: "الاسم كما يظهر لدى البنك",
      },
      {
        key: "payment_method",
        ar: "طريقة الصرف",
        aliases: ["طريقة الدفع", "وسيلة الصرف"],
        example: "bank_transfer",
        hint: "تحويل بنكي (bank_transfer) / حماية الأجور (wps) / نقدي (cash)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "حساب الراتب الرئيسي",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },

  dependents: {
    id: "dependents",
    titleAr: "بيانات المرافقين",
    shortLabelAr: "المرافقون",
    subtitleAr: "إضافة وتحديث بيانات المرافقين والتابعين للموظفين للتأمين الطبي والمنافع",
    sheetName: "بيانات المرافقين",
    fileName: "نموذج_بيانات_المرافقين.xlsx",
    failedFileName: "صفوف_المرافقين_المرفوضة.xlsx",
    supportsUpsert: true,
    columns: [
      {
        key: "employee_no",
        ar: "الرقم الوظيفي",
        required: true,
        aliases: ["رقم الموظف", "employeeNo"],
        example: "EMP-001",
        hint: "الرقم الوظيفي للموظف المسجل في المنشأة",
      },
      {
        key: "full_name_ar",
        ar: "اسم المرافق بالعربية",
        required: true,
        aliases: ["اسم المرافق", "الاسم الكامل", "الاسم"],
        example: "سارة أحمد العتيبي",
        hint: "الاسم الكامل للمرافق باللغة العربية",
      },
      {
        key: "full_name_en",
        ar: "اسم المرافق بالإنجليزية",
        aliases: ["الاسم بالإنجليزية", "الاسم بالانجليزية"],
        example: "Sara Ahmed Alotaibi",
        hint: "الاسم الكامل للمرافق باللغة الإنجليزية (اختياري)",
      },
      {
        key: "relationship",
        ar: "صلة القرابة",
        required: true,
        aliases: ["القرابة", "العلاقة"],
        example: "spouse",
        hint: "زوج/زوجة (spouse) / ابن (son) / ابنة (daughter) / أب (father) / أم (mother) / أخرى (other)",
      },
      {
        key: "national_id_or_iqama",
        ar: "رقم الهوية / الإقامة",
        aliases: ["الهوية", "الإقامة", "الاقامة", "رقم الهوية", "رقم الإقامة", "رقم الهوية أو الإقامة"],
        example: "1098765432",
        hint: "رقم الهوية الوطنية أو الإقامة أو رقم الحدود للمرافق",
      },
      {
        key: "birth_date",
        ar: "تاريخ الميلاد",
        aliases: ["الميلاد"],
        example: "2015-06-15",
        hint: "صيغة YYYY-MM-DD",
      },
      {
        key: "gender",
        ar: "الجنس",
        aliases: ["النوع"],
        example: "female",
        hint: "ذكر (male) / أنثى (female)",
      },
      {
        key: "nationality",
        ar: "الجنسية",
        example: "سعودي",
        hint: "جنسية المرافق",
      },
      {
        key: "passport_no",
        ar: "رقم الجواز",
        aliases: ["الجواز", "جواز السفر"],
        example: "A12345678",
        hint: "رقم جواز السفر (اختياري)",
      },
      {
        key: "insurance_class",
        ar: "فئة التأمين الطبي",
        aliases: ["فئة التأمين", "التأمين الطبي"],
        example: "VIP",
        hint: "فئة وثيقة التأمين الطبي (مثل VIP، A، B)",
      },
      {
        key: "notes",
        ar: "ملاحظات",
        aliases: ["ملاحظة"],
        example: "مشمول بالتأمين الطبي",
        hint: "ملاحظات إضافية اختيارية",
      },
    ],
  },
};

export const BULK_EXCEL_MODULE_IDS: readonly BulkExcelModuleId[] = [
  "earnings",
  "deductions",
  "contracts",
  "bank_accounts",
  "dependents",
];

// ── Lookup & Normalization Helpers ──────────────────────────────────────────

const DATE_COLUMN_KEYS = new Set([
  "effective_date",
  "contract_start_date",
  "contract_end_date",
  "probation_end_date",
  "birth_date",
]);

function normalizeHeaderToken(header: string): string {
  return header
    .trim()
    .replace(/\s*\*+$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

const MODULE_HEADER_MAPS: Record<BulkExcelModuleId, Map<string, string>> = (() => {
  const maps = {} as Record<BulkExcelModuleId, Map<string, string>>;
  for (const moduleId of BULK_EXCEL_MODULE_IDS) {
    const map = new Map<string, string>();
    for (const col of BULK_EXCEL_MODULES[moduleId].columns) {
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

/** Convert Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits to ASCII 0-9. */
export function toAsciiDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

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

function extractIsoDateText(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;

  if (typeof v === "number" && Number.isFinite(v) && v > 1000 && v < 100000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }

  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return [
      v.getFullYear(),
      String(v.getMonth() + 1).padStart(2, "0"),
      String(v.getDate()).padStart(2, "0"),
    ].join("-");
  }

  const s = cleanStr(v);
  if (!s) return null;

  // Handle stringified Excel serial dates (e.g., "46023")
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 1000 && serial < 100000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
      return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
    }
  }

  const normalized = s.replace(/[/.]/g, "-");
  let match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  }

  match = normalized.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (match) {
    return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  }

  return null;
}

/** Parse ISO date, DD-MM-YYYY, Date object, or Excel serial number into strict YYYY-MM-DD. */
export function parseBulkDate(v: unknown): string | null {
  const iso = extractIsoDateText(v);
  if (!iso) return null;
  const stamp = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(stamp)) return null;
  return new Date(stamp).toISOString().slice(0, 10) === iso ? iso : null;
}

function parsePayrollMonth(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;

  if (typeof v === "number" || v instanceof Date) {
    const iso = parseBulkDate(v);
    return iso ? iso.slice(0, 7) : null;
  }

  const s = cleanStr(v).replace(/[/.]/g, "-");
  if (!s) return null;

  const ym = s.match(/^(\d{4})-(\d{1,2})$/);
  if (ym) {
    const monthNum = Number(ym[2]);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${ym[1]}-${String(monthNum).padStart(2, "0")}`;
    }
    return null;
  }

  const my = s.match(/^(\d{1,2})-(\d{4})$/);
  if (my) {
    const monthNum = Number(my[1]);
    if (monthNum >= 1 && monthNum <= 12) {
      return `${my[2]}-${String(monthNum).padStart(2, "0")}`;
    }
    return null;
  }

  const fullDate = parseBulkDate(s);
  return fullDate ? fullDate.slice(0, 7) : null;
}

/**
 * Full ISO 13616 Mod-97 IBAN validation.
 * Strips spaces/hyphens, converts Arabic digits, uppercases, enforces 24-char length for SA IBANs,
 * and computes iterative Mod-97 remainder === 1.
 */
export function isValidIbanMod97(iban: string): boolean {
  const cleaned = toAsciiDigits(String(iban ?? ""))
    .replace(/[\s-]+/g, "")
    .toUpperCase();

  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(cleaned)) {
    return false;
  }

  if (cleaned.startsWith("SA") && cleaned.length !== 24) {
    return false;
  }

  const rearranged = cleaned.slice(4) + cleaned.slice(0, 4);
  let expanded = "";
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      expanded += String(code - 55);
    } else if (code >= 48 && code <= 57) {
      expanded += rearranged[i];
    } else {
      return false;
    }
  }

  let remainder = 0;
  for (let i = 0; i < expanded.length; i++) {
    remainder = (remainder * 10 + (expanded.charCodeAt(i) - 48)) % 97;
  }

  return remainder === 1;
}

// ── Enum Dictionaries (Arabic & English) ────────────────────────────────────

const EARNING_CATEGORIES: Record<string, string> = {
  allowance: "allowance",
  بدل: "allowance",
  البدل: "allowance",
  bonus: "bonus",
  مكافأة: "bonus",
  مكافاة: "bonus",
  مكافئه: "bonus",
  commission: "commission",
  عمولة: "commission",
  عموله: "commission",
  overtime: "overtime",
  إضافي: "overtime",
  اضافي: "overtime",
  "عمل إضافي": "overtime",
  "عمل اضافي": "overtime",
  other: "other",
  أخرى: "other",
  اخرى: "other",
};

const DEDUCTION_CATEGORIES: Record<string, string> = {
  absence: "absence",
  غياب: "absence",
  penalty: "penalty",
  جزاء: "penalty",
  مخالفة: "penalty",
  مخالفه: "penalty",
  loan_installment: "loan_installment",
  "قسط سلفة": "loan_installment",
  "قسط سلفه": "loan_installment",
  سلفة: "loan_installment",
  سلفه: "loan_installment",
  social_insurance: "social_insurance",
  تأمينات: "social_insurance",
  تامينات: "social_insurance",
  "تأمينات اجتماعية": "social_insurance",
  "تامينات اجتماعية": "social_insurance",
  other: "other",
  أخرى: "other",
  اخرى: "other",
};

const RECURRENCE_MAP: Record<string, string> = {
  one_time: "one_time",
  onetime: "one_time",
  "مرة واحدة": "one_time",
  "مرة واحده": "one_time",
  "لمرة واحدة": "one_time",
  monthly: "monthly",
  شهري: "monthly",
  شهريا: "monthly",
  شهرياً: "monthly",
};

const CONTRACT_TYPE_MAP: Record<string, string> = {
  full_time: "full_time",
  "full time": "full_time",
  "دوام كامل": "full_time",
  part_time: "part_time",
  "part time": "part_time",
  "دوام جزئي": "part_time",
  contractor: "contractor",
  متعاقد: "contractor",
  seasonal: "seasonal",
  موسمي: "seasonal",
  internship: "internship",
  تدريب: "internship",
  متدرب: "internship",
  fixed: "fixed",
  محدد: "fixed",
  "محدد المدة": "fixed",
  indefinite: "indefinite",
  "غير محدد": "indefinite",
  "غير محدد المدة": "indefinite",
};

const WORK_TYPE_MAP: Record<string, string> = {
  on_site: "on_site",
  onsite: "on_site",
  "on-site": "on_site",
  حضوري: "on_site",
  مكتبي: "on_site",
  hybrid: "hybrid",
  هجين: "hybrid",
  مرن: "hybrid",
  remote: "remote",
  "عن بعد": "remote",
  "عن بُعد": "remote",
};

const CONTRACT_STATUS_MAP: Record<string, string> = {
  active: "active",
  نشط: "active",
  ساري: "active",
  فعال: "active",
  draft: "draft",
  مسودة: "draft",
  مسوده: "draft",
  expired: "expired",
  منتهي: "expired",
  terminated: "terminated",
  ملغي: "terminated",
  ملغى: "terminated",
  منهي: "terminated",
};

const PAYMENT_METHOD_MAP: Record<string, string> = {
  bank_transfer: "bank_transfer",
  "bank transfer": "bank_transfer",
  "تحويل بنكي": "bank_transfer",
  تحويل: "bank_transfer",
  wps: "wps",
  "حماية الأجور": "wps",
  "حماية الاجور": "wps",
  cash: "cash",
  نقدي: "cash",
  كاش: "cash",
};

const RELATIONSHIP_MAP: Record<string, string> = {
  spouse: "spouse",
  زوج: "spouse",
  زوجة: "spouse",
  زوجه: "spouse",
  son: "son",
  ابن: "son",
  إبن: "son",
  daughter: "daughter",
  ابنة: "daughter",
  إبنة: "daughter",
  ابنه: "daughter",
  father: "father",
  أب: "father",
  اب: "father",
  والد: "father",
  mother: "mother",
  أم: "mother",
  ام: "mother",
  والدة: "mother",
  والده: "mother",
  other: "other",
  أخرى: "other",
  اخرى: "other",
};

const GENDER_MAP: Record<string, string> = {
  male: "male",
  ذكر: "male",
  female: "female",
  أنثى: "female",
  انثى: "female",
  أنثي: "female",
  انثي: "female",
};

function lookupEnum(dict: Record<string, string>, raw: unknown): string | null {
  const key = cleanEnumKey(raw);
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : null;
}

// ── Public Row Normalization & Template Builders ────────────────────────────

/**
 * Normalize a raw Excel/CSV row for a given module:
 * - Maps Arabic headers (with or without trailing " *"), aliases, and canonical English keys
 * - Converts Arabic/Hindi numerals to ASCII digits
 * - Converts Excel serial dates / Date objects to YYYY-MM-DD for date fields
 * - Preserves `__sheetRow` if present
 */
export function normalizeBulkModuleRow(
  moduleId: BulkExcelModuleId,
  rawRow: Record<string, unknown>,
): Record<string, unknown> {
  const headerMap = MODULE_HEADER_MAPS[moduleId];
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

    if (DATE_COLUMN_KEYS.has(canonical)) {
      const parsed = parseBulkDate(rawVal);
      out[canonical] = parsed ?? cleanStr(rawVal);
      continue;
    }

    if (canonical === "payroll_month") {
      const parsed = parsePayrollMonth(rawVal);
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

export function buildBulkModuleTemplateHeaders(moduleId: BulkExcelModuleId): string[] {
  return BULK_EXCEL_MODULES[moduleId].columns.map((c) => (c.required ? `${c.ar} *` : c.ar));
}

export function buildBulkModuleExampleRow(moduleId: BulkExcelModuleId): string[] {
  return BULK_EXCEL_MODULES[moduleId].columns.map((c) => c.example);
}

// ── Row Validation Engine ───────────────────────────────────────────────────

export function validateBulkModuleRows(
  moduleId: BulkExcelModuleId,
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

    const norm = normalizeBulkModuleRow(moduleId, raw ?? {});
    const problems: string[] = [];
    const employeeNo = cleanStr(norm.employee_no);

    if (!employeeNo) {
      problems.push("الرقم الوظيفي مطلوب");
    }

    if (moduleId === "earnings" || moduleId === "deductions") {
      const isEarning = moduleId === "earnings";
      const labelAr = isEarning ? "الاستحقاق" : "الاستقطاع";
      const titleAr = cleanStr(norm.title_ar);
      const amount = parseNumeric(norm.amount);
      const rawCategory = cleanStr(norm.category);
      const category = rawCategory
        ? lookupEnum(isEarning ? EARNING_CATEGORIES : DEDUCTION_CATEGORIES, rawCategory)
        : isEarning
          ? "allowance"
          : "other";
      const rawRecurrence = cleanStr(norm.recurrence);
      const recurrence = rawRecurrence ? lookupEnum(RECURRENCE_MAP, rawRecurrence) : "one_time";
      const effectiveDate = parseBulkDate(norm.effective_date);
      const rawPayrollMonth = cleanStr(norm.payroll_month);
      const payrollMonth = rawPayrollMonth
        ? parsePayrollMonth(norm.payroll_month)
        : effectiveDate
          ? effectiveDate.slice(0, 7)
          : null;
      const notes = cleanStr(norm.notes) || null;

      if (!titleAr) problems.push(`مسمى ${labelAr} مطلوب`);
      if (amount === null || amount <= 0) {
        problems.push(`مبلغ ${labelAr} يجب أن يكون رقماً موجباً أكبر من صفر`);
      }
      if (rawCategory && !category) {
        problems.push(
          isEarning
            ? "تصنيف الاستحقاق غير معروف (المتاح: بدل، مكافأة، عمولة، إضافي، أخرى)"
            : "تصنيف الاستقطاع غير معروف (المتاح: غياب، جزاء، قسط سلفة، تأمينات، أخرى)",
        );
      }
      if (rawRecurrence && !recurrence) {
        problems.push("نوع التكرار غير معروف (المتاح: مرة واحدة، شهري)");
      }
      if (!effectiveDate) {
        problems.push(`تاريخ ${labelAr} مطلوب وبصيغة صحيحة (YYYY-MM-DD)`);
      }
      if (rawPayrollMonth && !payrollMonth) {
        problems.push("شهر المسير يجب أن يكون بصيغة YYYY-MM");
      }

      if (problems.length) {
        errors.push({ row, message: problems.join("، ") });
        return;
      }

      valid.push({
        row,
        employeeNo,
        record: {
          employee_no: employeeNo,
          title_ar: titleAr,
          amount: roundMoney(amount!),
          category: category!,
          recurrence: recurrence!,
          effective_date: effectiveDate!,
          payroll_month: payrollMonth!,
          notes,
        },
      });
      return;
    }

    if (moduleId === "contracts") {
      const rawContractType = cleanStr(norm.contract_type);
      const contractType = rawContractType ? lookupEnum(CONTRACT_TYPE_MAP, rawContractType) : null;
      const startDate = parseBulkDate(norm.contract_start_date);
      const rawEndDate = cleanStr(norm.contract_end_date);
      const endDate = rawEndDate ? parseBulkDate(norm.contract_end_date) : null;
      const rawProbationEnd = cleanStr(norm.probation_end_date);
      const probationEndDate = rawProbationEnd ? parseBulkDate(norm.probation_end_date) : null;
      const qiwaContractNo = cleanStr(norm.qiwa_contract_no) || null;

      const basicSalary = parseNumeric(norm.basic_salary);
      const rawHousing = cleanStr(norm.housing_allowance);
      const housingAllowance = rawHousing ? parseNumeric(norm.housing_allowance) : 0;
      const rawTransport = cleanStr(norm.transport_allowance);
      const transportAllowance = rawTransport ? parseNumeric(norm.transport_allowance) : 0;
      const rawOther = cleanStr(norm.other_allowances);
      const otherAllowances = rawOther ? parseNumeric(norm.other_allowances) : 0;

      const rawWorkType = cleanStr(norm.work_type);
      const workType = rawWorkType ? lookupEnum(WORK_TYPE_MAP, rawWorkType) : "on_site";
      const rawStatus = cleanStr(norm.status);
      const status = rawStatus ? lookupEnum(CONTRACT_STATUS_MAP, rawStatus) : "active";
      const notes = cleanStr(norm.notes) || null;

      if (!rawContractType) {
        problems.push("نوع العقد مطلوب");
      } else if (!contractType) {
        problems.push("نوع العقد غير معروف (المتاح: دوام كامل، دوام جزئي، متعاقد، موسمي، تدريب)");
      }
      if (!startDate) {
        problems.push("تاريخ بداية العقد مطلوب وبصيغة صحيحة (YYYY-MM-DD)");
      }
      if (rawEndDate && !endDate) {
        problems.push("تاريخ نهاية العقد غير صحيح (المطلوب YYYY-MM-DD)");
      }
      if (startDate && endDate && endDate < startDate) {
        problems.push("تاريخ نهاية العقد يجب أن يكون في أو بعد تاريخ بداية العقد");
      }
      if (rawProbationEnd && !probationEndDate) {
        problems.push("تاريخ نهاية فترة التجربة غير صحيح (المطلوب YYYY-MM-DD)");
      }
      if (startDate && probationEndDate && probationEndDate < startDate) {
        problems.push("تاريخ نهاية فترة التجربة يجب أن يكون في أو بعد تاريخ بداية العقد");
      }
      if (basicSalary === null || basicSalary <= 0) {
        problems.push("الراتب الأساسي مطلوب ويجب أن يكون رقماً موجباً أكبر من صفر");
      }
      if (housingAllowance === null || housingAllowance < 0) {
        problems.push("بدل السكن يجب أن يكون رقماً غير سالب");
      }
      if (transportAllowance === null || transportAllowance < 0) {
        problems.push("بدل النقل يجب أن يكون رقماً غير سالب");
      }
      if (otherAllowances === null || otherAllowances < 0) {
        problems.push("البدلات الأخرى يجب أن تكون رقماً غير سالب");
      }
      if (rawWorkType && !workType) {
        problems.push("بيئة العمل غير معروفة (المتاح: حضوري، هجين، عن بعد)");
      }
      if (rawStatus && !status) {
        problems.push("حالة العقد غير معروفة (المتاح: نشط، مسودة، منتهي، ملغي)");
      }

      if (problems.length) {
        errors.push({ row, message: problems.join("، ") });
        return;
      }

      const b = roundMoney(basicSalary!);
      const h = roundMoney(housingAllowance!);
      const t = roundMoney(transportAllowance!);
      const o = roundMoney(otherAllowances!);
      const totalSalary = roundMoney(b + h + t + o);

      valid.push({
        row,
        employeeNo,
        record: {
          employee_no: employeeNo,
          contract_type: contractType!,
          contract_start_date: startDate!,
          contract_end_date: endDate,
          probation_end_date: probationEndDate,
          qiwa_contract_no: qiwaContractNo,
          basic_salary: b,
          housing_allowance: h,
          transport_allowance: t,
          other_allowances: o,
          total_salary: totalSalary,
          work_type: workType!,
          status: status!,
          notes,
        },
      });
      return;
    }

    if (moduleId === "bank_accounts") {
      const bankName = cleanStr(norm.bank_name);
      const rawIban = cleanStr(norm.iban);
      const cleanedIban = rawIban.replace(/[\s-]+/g, "").toUpperCase();
      const bankCode = cleanStr(norm.bank_code).toUpperCase() || null;
      const accountHolderName = cleanStr(norm.account_holder_name) || null;
      const rawPaymentMethod = cleanStr(norm.payment_method);
      const paymentMethod = rawPaymentMethod
        ? lookupEnum(PAYMENT_METHOD_MAP, rawPaymentMethod)
        : "bank_transfer";
      const notes = cleanStr(norm.notes) || null;

      if (!bankName) problems.push("اسم البنك مطلوب");
      if (!cleanedIban) {
        problems.push("رقم الآيبان (IBAN) مطلوب");
      } else if (!isValidIbanMod97(cleanedIban)) {
        if (cleanedIban.startsWith("SA") && cleanedIban.length !== 24) {
          problems.push("رقم الآيبان السعودي يجب أن يبدأ بـ SA ويتكون من 24 خانة");
        } else {
          problems.push("رقم الآيبان (IBAN) غير صحيح وفق معيار التحقق ISO 13616 (Mod-97)");
        }
      }
      if (rawPaymentMethod && !paymentMethod) {
        problems.push("طريقة الصرف غير معروفة (المتاح: تحويل بنكي، حماية الأجور، نقدي)");
      }

      if (problems.length) {
        errors.push({ row, message: problems.join("، ") });
        return;
      }

      valid.push({
        row,
        employeeNo,
        record: {
          employee_no: employeeNo,
          bank_name: bankName,
          iban: cleanedIban,
          bank_code: bankCode,
          account_holder_name: accountHolderName,
          payment_method: paymentMethod!,
          notes,
        },
      });
      return;
    }

    // moduleId === "dependents"
    const fullNameAr = cleanStr(norm.full_name_ar).replace(/\s+/g, " ");
    const fullNameEn = cleanStr(norm.full_name_en).replace(/\s+/g, " ") || null;
    const rawRelationship = cleanStr(norm.relationship);
    const relationship = rawRelationship ? lookupEnum(RELATIONSHIP_MAP, rawRelationship) : null;
    const nationalIdOrIqama = cleanStr(norm.national_id_or_iqama) || null;
    const rawBirthDate = cleanStr(norm.birth_date);
    const birthDate = rawBirthDate ? parseBulkDate(norm.birth_date) : null;
    const rawGender = cleanStr(norm.gender);
    const gender = rawGender ? lookupEnum(GENDER_MAP, rawGender) : null;
    const nationality = cleanStr(norm.nationality) || null;
    const passportNo = cleanStr(norm.passport_no).toUpperCase() || null;
    const insuranceClass = cleanStr(norm.insurance_class) || null;
    const notes = cleanStr(norm.notes) || null;

    if (!fullNameAr) problems.push("اسم المرافق بالعربية مطلوب");
    if (!rawRelationship) {
      problems.push("صلة القرابة مطلوبة");
    } else if (!relationship) {
      problems.push("صلة القرابة غير معروفة (المتاح: زوج/زوجة، ابن، ابنة، أب، أم، أخرى)");
    }
    if (nationalIdOrIqama && !/^[A-Za-z0-9-]{6,20}$/.test(nationalIdOrIqama)) {
      problems.push("رقم الهوية / الإقامة غير صحيح");
    }
    if (rawBirthDate && !birthDate) {
      problems.push("تاريخ الميلاد غير صحيح (المطلوب YYYY-MM-DD)");
    }
    if (rawGender && !gender) {
      problems.push("الجنس غير معروف (المتاح: ذكر، أنثى)");
    }

    if (problems.length) {
      errors.push({ row, message: problems.join("، ") });
      return;
    }

    valid.push({
      row,
      employeeNo,
      record: {
        employee_no: employeeNo,
        full_name_ar: fullNameAr,
        full_name_en: fullNameEn,
        relationship: relationship!,
        national_id_or_iqama: nationalIdOrIqama,
        birth_date: birthDate,
        gender,
        nationality,
        passport_no: passportNo,
        insurance_class: insuranceClass,
        notes,
      },
    });
  });

  return { valid, errors };
}
