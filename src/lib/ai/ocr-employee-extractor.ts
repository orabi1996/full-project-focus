/**
 * MadarX Enterprise AI: OCR Document & Image Employee Data Extractor
 * Uses client-side Tesseract.js (Arabic + English) with NLP Regex Entity Extraction
 * Capable of extracting structured Employee records from:
 * - Scanned physical forms & handwritten/printed paper
 * - National ID cards (هوية وطنية / إقامة / رقم قومي / بطاقة مدنية)
 * - Screenshots and photos of resumes or employee sheets
 * - Natural language voice transcriptions & typed chat prompts
 */

import { createWorker } from "tesseract.js";
import type { Gender, MaritalStatus, ContractType, EmployeeStatus } from "../../types";

export type ExtractableEmployeeField =
  | "firstNameAr"
  | "lastNameAr"
  | "firstNameEn"
  | "lastNameEn"
  | "nationalIdOrIqama"
  | "jobTitleAr"
  | "departmentName"
  | "basicSalary"
  | "housingAllowance"
  | "transportAllowance"
  | "nationality"
  | "phone"
  | "email"
  | "birthDate"
  | "hireDate"
  | "gender"
  | "maritalStatus"
  | "employeeNo";

export const REQUIRED_EMPLOYEE_EXTRACTION_FIELDS = [
  "firstNameAr",
  "lastNameAr",
  "nationalIdOrIqama",
  "jobTitleAr",
  "basicSalary",
  "phone",
  "email",
] as const;

export type RequiredEmployeeExtractionField =
  (typeof REQUIRED_EMPLOYEE_EXTRACTION_FIELDS)[number];

export const EMPLOYEE_FIELD_LABELS_AR: Record<ExtractableEmployeeField, string> = {
  firstNameAr: "الاسم الأول",
  lastNameAr: "اسم العائلة",
  firstNameEn: "الاسم الأول (إنجليزي)",
  lastNameEn: "اسم العائلة (إنجليزي)",
  nationalIdOrIqama: "رقم الهوية / الإقامة",
  jobTitleAr: "المسمى الوظيفي",
  departmentName: "الإدارة / القسم",
  basicSalary: "الراتب الأساسي",
  housingAllowance: "بدل السكن",
  transportAllowance: "بدل النقل",
  nationality: "الجنسية",
  phone: "رقم الجوال",
  email: "البريد الإلكتروني",
  birthDate: "تاريخ الميلاد",
  hireDate: "تاريخ المباشرة",
  gender: "الجنس",
  maritalStatus: "الحالة الاجتماعية",
  employeeNo: "الرقم الوظيفي",
};

export interface ExtractedEmployeeDraft {
  firstNameAr: string;
  lastNameAr: string;
  firstNameEn: string;
  lastNameEn: string;
  nationalIdOrIqama: string;
  jobTitleAr: string;
  jobTitleEn: string;
  departmentId: string;
  departmentName: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  totalSalary: number;
  nationality: string;
  phone: string;
  email: string;
  gender: Gender | null;
  maritalStatus: MaritalStatus | null;
  birthDate: string;
  hireDate: string;
  contractType: ContractType;
  status: EmployeeStatus;
  workLocationId: string;
  subsidiaryId: string;
  employeeNo: string;
  rawText?: string;
  confidenceScore: number;
  /** List of fields genuinely extracted from the source text/document (never fabricated) */
  extractedFields: ExtractableEmployeeField[];
  /** Per-field extraction confidence score (0 = not present in source) */
  fieldConfidence: Record<ExtractableEmployeeField, number>;
  /** Required HR fields that were not found and must be supplied before saving */
  missingRequiredFields: RequiredEmployeeExtractionField[];
  /** Explicit human-in-the-loop safeguard; always true for AI/OCR drafts */
  requiresHumanReview: boolean;
}

const employeeDocumentFields = {
  name: { label: "الاسم", pattern: /^(?:الاسم(?:[ \t]+الكامل)?|اسم الموظف|(?:employee |full )?name)[ \t]*[:：][ \t]*(.+)$/im },
  identity: { label: "رقم الهوية أو الإقامة", pattern: /^(?:رقم الهوية|رقم الإقامة|الرقم القومي|national id|iqama(?: number)?)[ \t]*[:：][ \t]*(.+)$/im },
  jobTitle: { label: "المسمى الوظيفي", pattern: /^(?:المسمى الوظيفي|job title)[ \t]*[:：][ \t]*(.+)$/im },
  department: { label: "القسم", pattern: /^(?:القسم|department)[ \t]*[:：][ \t]*(.+)$/im },
  basicSalary: { label: "الراتب الأساسي", pattern: /^(?:الراتب الأساسي|راتب أساسي|basic salary)[ \t]*[:：][ \t]*(.+)$/im },
  housingAllowance: { label: "بدل السكن", pattern: /^(?:بدل السكن|بدل سكن|housing allowance)[ \t]*[:：][ \t]*(.+)$/im },
  transportAllowance: { label: "بدل النقل", pattern: /^(?:بدل النقل|بدل نقل|transport(?:ation)? allowance)[ \t]*[:：][ \t]*(.+)$/im },
  nationality: { label: "الجنسية", pattern: /^(?:الجنسية|nationality)[ \t]*[:：][ \t]*(.+)$/im },
  phone: { label: "الجوال", pattern: /^(?:الجوال|رقم الجوال|الهاتف|phone|mobile)[ \t]*[:：][ \t]*(.+)$/im },
  email: { label: "البريد الإلكتروني", pattern: /^(?:البريد الإلكتروني|email|e-mail)[ \t]*[:：][ \t]*(.+)$/im },
} satisfies Record<string, { label: string; pattern: RegExp }>;

export interface OCROutputResult {
  success: boolean;
  rawText: string;
  confidence: number;
  extractedDraft: ExtractedEmployeeDraft | null;
  fields: Array<{ label: string; value: string }>;
  error?: string;
}

function createEmptyFieldConfidence(): Record<ExtractableEmployeeField, number> {
  return {
    firstNameAr: 0,
    lastNameAr: 0,
    firstNameEn: 0,
    lastNameEn: 0,
    nationalIdOrIqama: 0,
    jobTitleAr: 0,
    departmentName: 0,
    basicSalary: 0,
    housingAllowance: 0,
    transportAllowance: 0,
    nationality: 0,
    phone: 0,
    email: 0,
    birthDate: 0,
    hireDate: 0,
    gender: 0,
    maritalStatus: 0,
    employeeNo: 0,
  };
}

/**
 * Evaluates which required HR fields are still empty/missing on an employee draft.
 */
export function getMissingRequiredEmployeeFields(
  draft: Pick<
    ExtractedEmployeeDraft,
    | "firstNameAr"
    | "lastNameAr"
    | "nationalIdOrIqama"
    | "jobTitleAr"
    | "basicSalary"
    | "phone"
    | "email"
  >
): RequiredEmployeeExtractionField[] {
  const missing: RequiredEmployeeExtractionField[] = [];
  if (!draft.firstNameAr?.trim()) missing.push("firstNameAr");
  if (!draft.lastNameAr?.trim()) missing.push("lastNameAr");
  if (!draft.nationalIdOrIqama?.trim()) missing.push("nationalIdOrIqama");
  if (!draft.jobTitleAr?.trim()) missing.push("jobTitleAr");
  if (!Number.isFinite(draft.basicSalary) || draft.basicSalary <= 0) missing.push("basicSalary");
  if (!draft.phone?.trim()) missing.push("phone");
  if (!draft.email?.trim()) missing.push("email");
  return missing;
}

/**
 * Normalizes Arabic text for flexible matching (removes accents, normalizes hamzas)
 */
function normalizeArabic(text: string): string {
  return text
    .replace(/[أإآء]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[\u064B-\u065F\u0670]/g, "") // remove tashkeel
    .trim();
}

/**
 * Normalizes a matched date string (YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY) to ISO YYYY-MM-DD.
 * Returns empty string if invalid.
 */
function normalizeExtractedDate(rawDate: string): string {
  const trimmed = rawDate.trim();
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year >= 1940 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return "";
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (year >= 1940 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return "";
}

// Unicode/Arabic-safe trailing boundary (JS `\b` only matches ASCII [A-Za-z0-9_])
const ARABIC_NAME_STOP_PATTERN =
  /\s+(?:مهندس|مهندسة|مطور|مطورة|مبرمج|مبرمجة|محاسب|محاسبة|أخصائي|اخصائي|أخصائية|اخصائية|مدير|مديرة|مشرف|مشرفة|مسؤول|مسئول|مسؤولة|مسئولة|مندوب|مندوبة|بائع|موظف|موظفة|فني|عامل|طبيب|طبيبة|صيدلي|معقب|في\s+قسم|في\s+إدارة|في\s+ادارة|و?قسم|و?إدارة|و?ادارة|و?براتب|راتب|و?راتبه|و?راتبها|و?الراتب|و?هوية|و?هويه|و?هويته|و?هويتها|و?الهوية|و?الهويه|و?إقامة|و?اقامة|و?إقامته|و?اقامته|و?الإقامة|و?الاقامة|و?رقم|و?جنسيته|و?جنسيتها|و?جنسية|و?جوال|و?جواله|و?جوالها|و?هاتف|و?موبايل|و?إيميل|و?ايميل|و?بريد|و?تاريخ|و?بدل|يعمل|تعمل)(?=$|[\s,،.:;!?()\-–—/]).*$/i;

const NON_NAME_WORDS = new Set([
  "جديد",
  "جديدة",
  "موظف",
  "موظفة",
  "مستخرج",
  "مستند",
  "صورة",
  "بالصوت",
  "بالصورة",
  "من",
  "في",
  "على",
]);

function cleanArabicNameCandidate(rawCandidate: string): string[] {
  const cleaned = rawCandidate
    .replace(ARABIC_NAME_STOP_PATTERN, "")
    .replace(/[-_–:|•]/g, " ")
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/\s+/)
    .filter((token) => token.length > 1 && /[\u0600-\u06FF]/.test(token) && !NON_NAME_WORDS.has(token));
}

/**
 * Parses structured employee details honestly from any raw Arabic or English text.
 * Never fabricates default values for missing fields; leaves unextracted fields empty
 * and reports per-field confidence and missing required HR fields.
 */
export function parseEmployeeDetailsFromText(
  rawText: string,
  departments: Array<{ id: string; nameAr: string }> = []
): ExtractedEmployeeDraft {
  const source = (rawText || "").trim();
  const normalized = normalizeArabic(source);
  const fieldConfidence = createEmptyFieldConfidence();
  const extractedSet = new Set<ExtractableEmployeeField>();

  const markExtracted = (field: ExtractableEmployeeField, score: number) => {
    extractedSet.add(field);
    fieldConfidence[field] = Number(Math.min(1, Math.max(0, score)).toFixed(2));
  };

  // 1. Extract Arabic Full Name (never fabricated)
  let firstNameAr = "";
  let lastNameAr = "";

  const nameMatch = source.match(
    /(?:اسم(?:\s+الموظف)?|اسمه|اسمها|الاسم\s*الكامل|الاسم)[:\s]+([^\n,،\d]{2,80})/i
  );
  if (nameMatch?.[1]) {
    const parts = cleanArabicNameCandidate(nameMatch[1]);
    if (parts.length >= 2) {
      firstNameAr = parts[0];
      lastNameAr = parts.slice(1).join(" ");
      markExtracted("firstNameAr", 0.9);
      markExtracted("lastNameAr", 0.88);
    } else if (parts.length === 1) {
      firstNameAr = parts[0];
      markExtracted("firstNameAr", 0.78);
    }
  } else {
    const addMatch = source.match(
      /(?:أضف|اضف|تسجيل|سجل|إضافة|اضافة|ضيف)\s+موظف(?:ة)?(?:\s+جديد(?:ة)?)?(?:\s+(?:اسمه|اسمها))?\s+([^\d,،\n]{2,80})/i
    );
    if (addMatch?.[1]) {
      const parts = cleanArabicNameCandidate(addMatch[1]);
      if (parts.length >= 2) {
        firstNameAr = parts[0];
        lastNameAr = parts.slice(1).join(" ");
        markExtracted("firstNameAr", 0.86);
        markExtracted("lastNameAr", 0.84);
      } else if (parts.length === 1) {
        firstNameAr = parts[0];
        markExtracted("firstNameAr", 0.74);
      }
    }
  }

  // 1b. Extract English Name only if explicitly present
  let firstNameEn = "";
  let lastNameEn = "";
  const enNameMatch = source.match(
    /(?:Employee\s+Name|Full\s+Name|English\s+Name|Name)[:\s]+([A-Za-z][A-Za-z'-]+(?:\s+[A-Za-z][A-Za-z'-]+){0,3})/i
  );
  if (enNameMatch?.[1]) {
    const enParts = enNameMatch[1].trim().split(/\s+/).filter((p) => p.length > 1);
    if (enParts.length >= 2) {
      firstNameEn = enParts[0];
      lastNameEn = enParts.slice(1).join(" ");
      markExtracted("firstNameEn", 0.88);
      markExtracted("lastNameEn", 0.86);
    } else if (enParts.length === 1) {
      firstNameEn = enParts[0];
      markExtracted("firstNameEn", 0.76);
    }
  }

  // 2. Extract National ID / Iqama / Passport (never fabricated)
  let nationalIdOrIqama = "";
  const saudiIdMatch = source.match(/\b([12]\d{9})\b/);
  const egyptIdMatch = source.match(/\b([23]\d{13})\b/);
  const uaeIdMatch = source.match(/\b784-?\d{4}-?\d{7}-?\d\b/);
  const genericIdMatch = source.match(
    /(?:رقم\s*)?(?:الهوية|هوية|الإقامة|إقامة|اقامة|رقم\s*قومي|بطاقة|National\s*ID|Iqama|Civil\s*ID)[:\s]*([0-9A-Z]{7,15})/i
  );

  if (saudiIdMatch) {
    nationalIdOrIqama = saudiIdMatch[1];
    markExtracted("nationalIdOrIqama", 0.95);
  } else if (egyptIdMatch) {
    nationalIdOrIqama = egyptIdMatch[1];
    markExtracted("nationalIdOrIqama", 0.95);
  } else if (uaeIdMatch) {
    nationalIdOrIqama = uaeIdMatch[0].replace(/-/g, "");
    markExtracted("nationalIdOrIqama", 0.95);
  } else if (genericIdMatch?.[1]) {
    nationalIdOrIqama = genericIdMatch[1];
    markExtracted("nationalIdOrIqama", 0.86);
  }

  // 3. Extract Phone Number (never fabricated)
  let phone = "";
  const phonePrefixedMatch = source.match(
    /(?:جوال|جواله|جوالها|هاتف|هاتفه|تلفون|موبايل|اتصال|رقم\s*الجوال|رقم\s*جواله|رقم\s*الهاتف|phone|mobile|tel)[:\s]*(\+?\d[\d\s-]{8,14}\d)/i
  );
  if (phonePrefixedMatch?.[1]) {
    const candidate = phonePrefixedMatch[1].replace(/[\s-]/g, "");
    if (candidate !== nationalIdOrIqama) {
      phone = candidate;
      markExtracted("phone", 0.93);
    }
  }

  if (!phone) {
    const mobileMatch = source.match(/\b(?:\+9665|\+201|\+9715|05\d|01[0125])\d{7,8}\b/);
    if (mobileMatch && mobileMatch[0] !== nationalIdOrIqama) {
      phone = mobileMatch[0];
      markExtracted("phone", 0.88);
    } else {
      const allNumbers = Array.from(
        source.matchAll(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/g)
      )
        .map((m) => m[0].replace(/[\s()-]/g, ""))
        .filter((num) => num.length >= 9 && num.length <= 15 && num !== nationalIdOrIqama);
      if (allNumbers.length > 0) {
        phone = allNumbers[0];
        markExtracted("phone", 0.72);
      }
    }
  }

  // 4. Extract Email Address (never fabricated)
  let email = "";
  const emailMatch = source.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) {
    email = emailMatch[0].toLowerCase();
    markExtracted("email", 0.96);
  }

  // 5. Extract Job Title (only when genuinely matched or explicitly labeled)
  let jobTitleAr = "";
  let jobTitleEn = "";
  const knownTitles: Array<{ ar: string; en: string; keys: string[] }> = [
    { ar: "مهندس برمجيات", en: "Software Engineer", keys: ["مهندس برمجيات", "مبرمج", "مطور برمجيات", "software engineer", "developer"] },
    { ar: "مطور واجهات أمامية", en: "Frontend Developer", keys: ["مطور واجهات", "فرونت إند", "frontend", "ui developer"] },
    { ar: "مطور نظم خلفية", en: "Backend Developer", keys: ["باك إند", "مطور خلفي", "backend"] },
    { ar: "مدير موارد بشرية", en: "HR Manager", keys: ["مدير موارد بشرية", "مدير hr", "hr manager"] },
    { ar: "أخصائي موارد بشرية", en: "HR Specialist", keys: ["أخصائي موارد بشرية", "اخصائي موارد بشرية", "شؤون موظفين", "أخصائي hr", "hr specialist"] },
    { ar: "مدير مالي", en: "Finance Manager", keys: ["مدير مالي", "رئيس حسابات", "cfo", "finance manager"] },
    { ar: "محاسب مالي", en: "Financial Accountant", keys: ["محاسب عام", "محاسب مالي", "محاسب", "accountant"] },
    { ar: "مشرف مبيعات", en: "Sales Supervisor", keys: ["مشرف مبيعات", "مسؤول مبيعات", "sales supervisor"] },
    { ar: "أخصائي مبيعات", en: "Sales Specialist", keys: ["أخصائي مبيعات", "مندوب مبيعات", "بائع", "sales specialist"] },
    { ar: "أخصائي تسويق رقمي", en: "Digital Marketing Specialist", keys: ["أخصائي تسويق", "تسويق رقمي", "مسوق", "سوشيال ميديا", "digital marketing"] },
    { ar: "مدير عمليات", en: "Operations Manager", keys: ["مدير عمليات", "operations manager"] },
    { ar: "أخصائي أمن وسلامة", en: "Safety Officer", keys: ["أمن وسلامة", "أمن صناعي", "hse officer", "safety officer"] },
    { ar: "مسؤول علاقات حكومية", en: "Government Relations Officer", keys: ["معقب", "علاقات حكومية", "government relations"] },
  ];

  const lowerSource = source.toLowerCase();
  for (const t of knownTitles) {
    if (t.keys.some((k) => lowerSource.includes(k.toLowerCase()) || normalized.includes(normalizeArabic(k)))) {
      jobTitleAr = t.ar;
      jobTitleEn = t.en;
      markExtracted("jobTitleAr", 0.9);
      break;
    }
  }

  if (!jobTitleAr) {
    const labeledTitleMatch = source.match(
      /(?:المسمى\s*الوظيفي|المسمى|الوظيفة|Job\s*Title)[:\s]+([^\n,،\d]{2,50})/i
    );
    if (labeledTitleMatch?.[1]) {
      const cleanedTitle = labeledTitleMatch[1]
        .replace(/\s+(?:قسم|إدارة|ادارة|راتب|براتب|هوية|هويه|جوال|بريد)(?=$|[\s,،.:;!?()\-–—/]).*$/i, "")
        .trim();
      if (cleanedTitle.length >= 2) {
        jobTitleAr = cleanedTitle;
        markExtracted("jobTitleAr", 0.82);
      }
    }
  }

  // 6. Extract Department (only when matched against orgUnits or explicitly mentioned)
  let departmentId = "";
  let departmentName = "";

  if (departments.length > 0) {
    const matchedDept = departments.find(
      (d) =>
        d.nameAr.trim().length > 0 &&
        (source.includes(d.nameAr) || normalized.includes(normalizeArabic(d.nameAr)))
    );
    if (matchedDept) {
      departmentId = matchedDept.id;
      departmentName = matchedDept.nameAr;
      markExtracted("departmentName", 0.92);
    }
  }

  if (!departmentName) {
    if (normalized.includes("تقنيه المعلومات") || normalized.includes("قسم التقنيه") || /\bit\b/i.test(source)) {
      departmentId = "dept-it";
      departmentName = "تقنية المعلومات والتحول الرقمي";
      markExtracted("departmentName", 0.8);
    } else if (normalized.includes("الموارد البشريه") || normalized.includes("شؤون الموظفين")) {
      departmentId = "dept-hr";
      departmentName = "الموارد البشرية";
      markExtracted("departmentName", 0.8);
    } else if (normalized.includes("الشؤون الماليه") || normalized.includes("قسم الماليه") || normalized.includes("المحاسبه")) {
      departmentId = "dept-finance";
      departmentName = "الشؤون المالية والمحاسبة";
      markExtracted("departmentName", 0.8);
    } else if (normalized.includes("قسم المبيعات") || normalized.includes("اداره المبيعات")) {
      departmentId = "dept-sales";
      departmentName = "المبيعات وتطوير الأعمال";
      markExtracted("departmentName", 0.8);
    } else if (normalized.includes("قسم التسويق") || normalized.includes("اداره التسويق")) {
      departmentId = "dept-marketing";
      departmentName = "التسويق والاتصال المؤسسي";
      markExtracted("departmentName", 0.8);
    } else {
      const labeledDeptMatch = source.match(/(?:القسم|الإدارة|الادارة|Department)[:\s]+([^\n,،\d]{2,45})/i);
      if (labeledDeptMatch?.[1]) {
        const cleanedDept = labeledDeptMatch[1]
          .replace(/\s+(?:براتب|راتب|هوية|جوال|بريد|جنسية).*$/i, "")
          .trim();
        if (cleanedDept.length >= 2) {
          departmentName = cleanedDept;
          markExtracted("departmentName", 0.78);
        }
      }
    }
  }

  // 7. Extract Basic Salary & Allowances (never fabricated; default 0 when absent)
  let basicSalary = 0;
  let housingAllowance = 0;
  let transportAllowance = 0;
  let otherAllowances = 0;

  const salaryMatch = source.match(
    /(?:براتب(?:\s+أساسي|\s+اساسي)?|راتب(?:\s+أساسي|\s+اساسي)?|راتبه|راتبها|الراتب(?:\s+الأساسي|\s+الاساسي)?|الأساسي|الاساسي|Basic\s*Salary|Salary|Basic)[:\s]*([0-9,]{3,7})/i
  );
  if (salaryMatch?.[1]) {
    const num = parseFloat(salaryMatch[1].replace(/,/g, ""));
    if (Number.isFinite(num) && num > 0) {
      basicSalary = num;
      markExtracted("basicSalary", 0.93);
    }
  } else {
    const currMatch = source.match(/([0-9,]{3,7})\s*(?:ريال|ر\.س|جنيه|درهم|دينار|SAR|EGP|AED|KWD|OMR|QAR|BHD)/i);
    if (currMatch?.[1]) {
      const num = parseFloat(currMatch[1].replace(/,/g, ""));
      if (Number.isFinite(num) && num > 0) {
        basicSalary = num;
        markExtracted("basicSalary", 0.82);
      }
    }
  }

  const housingMatch = source.match(/(?:بدل\s+(?:السكن|سكن)|السكن|سكن|Housing(?:\s+Allowance)?)[:\s]*([0-9,]{2,6})/i);
  if (housingMatch?.[1]) {
    const hNum = parseFloat(housingMatch[1].replace(/,/g, ""));
    if (Number.isFinite(hNum) && hNum >= 0) {
      housingAllowance = hNum;
      markExtracted("housingAllowance", 0.9);
    }
  }

  const transportMatch = source.match(
    /(?:بدل\s+(?:النقل|نقل|المواصلات|مواصلات)|نقل|مواصلات|Transport(?:ation)?(?:\s+Allowance)?)[:\s]*([0-9,]{2,6})/i
  );
  if (transportMatch?.[1]) {
    const tNum = parseFloat(transportMatch[1].replace(/,/g, ""));
    if (Number.isFinite(tNum) && tNum >= 0) {
      transportAllowance = tNum;
      markExtracted("transportAllowance", 0.9);
    }
  }

  const otherAllowanceMatch = source.match(/(?:بدلات\s+أخرى|بدلات\s+اخرى|بدل\s+آخر|Other\s+Allowances?)[:\s]*([0-9,]{2,6})/i);
  if (otherAllowanceMatch?.[1]) {
    const oNum = parseFloat(otherAllowanceMatch[1].replace(/,/g, ""));
    if (Number.isFinite(oNum) && oNum >= 0) {
      otherAllowances = oNum;
    }
  }

  // 8. Extract Nationality (never fabricated)
  let nationality = "";
  const nationalityPatterns: Array<{ label: string; patterns: string[] }> = [
    { label: "سعودي", patterns: ["سعودي", "سعودية", "السعودية", "saudi"] },
    { label: "مصري", patterns: ["مصري", "مصرية", "مصر", "egyptian"] },
    { label: "إماراتي", patterns: ["إماراتي", "اماراتي", "إماراتية", "اماراتية", "الإمارات", "امارات", "emirati"] },
    { label: "أردني", patterns: ["أردني", "اردني", "أردنية", "اردن", "jordanian"] },
    { label: "سوري", patterns: ["سوري", "سورية", "سوريا", "syrian"] },
    { label: "هندي", patterns: ["هندي", "هندية", "الهند", "indian"] },
    { label: "يمني", patterns: ["يمني", "يمنية", "اليمن", "yemeni"] },
    { label: "سوداني", patterns: ["سوداني", "سودانية", "السودان", "sudanese"] },
    { label: "كويتي", patterns: ["كويتي", "كويتية", "الكويت", "kuwaiti"] },
    { label: "قطري", patterns: ["قطري", "قطرية", "قطر", "qatari"] },
    { label: "بحريني", patterns: ["بحريني", "بحرينية", "البحرين", "bahraini"] },
    { label: "عماني", patterns: ["عماني", "عمانية", "عمان", "omani"] },
    { label: "لبناني", patterns: ["لبناني", "لبنانية", "لبنان", "lebanese"] },
    { label: "فلسطيني", patterns: ["فلسطيني", "فلسطينية", "فلسطين", "palestinian"] },
    { label: "باكستاني", patterns: ["باكستاني", "باكستان", "pakistani"] },
    { label: "فلبيني", patterns: ["فلبيني", "فلبينية", "الفلبين", "filipino"] },
  ];

  for (const nat of nationalityPatterns) {
    if (nat.patterns.some((p) => lowerSource.includes(p.toLowerCase()) || normalized.includes(normalizeArabic(p)))) {
      nationality = nat.label;
      markExtracted("nationality", 0.92);
      break;
    }
  }

  // 9. Gender & Marital Status (never fabricated; null when absent)
  let gender: Gender | null = null;
  if (
    source.includes("أنثى") ||
    source.includes("انثى") ||
    source.includes("سيدة") ||
    source.includes("موظفة") ||
    /\bfemale\b/i.test(source)
  ) {
    gender = "female";
    markExtracted("gender", 0.9);
  } else if (source.includes("ذكر") || /\bmale\b/i.test(source)) {
    gender = "male";
    markExtracted("gender", 0.9);
  }

  let maritalStatus: MaritalStatus | null = null;
  if (source.includes("أعزب") || source.includes("اعزب") || source.includes("عزباء") || /\bsingle\b/i.test(source)) {
    maritalStatus = "single";
    markExtracted("maritalStatus", 0.9);
  } else if (source.includes("متزوج") || source.includes("متزوجة") || /\bmarried\b/i.test(source)) {
    maritalStatus = "married";
    markExtracted("maritalStatus", 0.9);
  } else if (source.includes("مطلق") || source.includes("مطلقة") || /\bdivorced\b/i.test(source)) {
    maritalStatus = "divorced";
    markExtracted("maritalStatus", 0.9);
  } else if (source.includes("أرمل") || source.includes("ارمل") || source.includes("أرملة") || /\bwidowed\b/i.test(source)) {
    maritalStatus = "widowed";
    markExtracted("maritalStatus", 0.9);
  }

  // 10. Dates (only when explicitly present in source; never fabricated)
  let birthDate = "";
  const birthDateMatch = source.match(
    /(?:تاريخ\s*الميلاد|الميلاد|Birth\s*Date|DOB)[:\s]*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/i
  );
  if (birthDateMatch?.[1]) {
    const parsedBirth = normalizeExtractedDate(birthDateMatch[1]);
    if (parsedBirth) {
      birthDate = parsedBirth;
      markExtracted("birthDate", 0.92);
    }
  }

  let hireDate = "";
  const hireDateMatch = source.match(
    /(?:تاريخ\s*(?:المباشرة|التعيين|الالتحاق)|المباشرة|Hire\s*Date|Join\s*Date)[:\s]*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/i
  );
  if (hireDateMatch?.[1]) {
    const parsedHire = normalizeExtractedDate(hireDateMatch[1]);
    if (parsedHire) {
      hireDate = parsedHire;
      markExtracted("hireDate", 0.92);
    }
  }

  // 11. Employee No (only if explicitly present in source; never randomly fabricated)
  let employeeNo = "";
  const empNoMatch = source.match(
    /(?:الرقم\s*الوظيفي|رقم\s*الموظف|Employee\s*(?:No|Number|ID))[:\s]*([A-Z0-9-]{3,20})|\b(EMP-\d{3,8})\b/i
  );
  if (empNoMatch) {
    const matchedCode = (empNoMatch[1] || empNoMatch[2] || "").trim().toUpperCase();
    if (matchedCode) {
      employeeNo = matchedCode;
      markExtracted("employeeNo", 0.92);
    }
  }

  const extractedFields = Array.from(extractedSet);
  const missingRequiredFields = getMissingRequiredEmployeeFields({
    firstNameAr,
    lastNameAr,
    nationalIdOrIqama,
    jobTitleAr,
    basicSalary,
    phone,
    email,
  });

  // Honest aggregate confidence score derived solely from genuinely extracted required/key fields
  let confidenceScore = 0;
  if (extractedFields.length > 0) {
    const avgExtractedConfidence =
      extractedFields.reduce((sum, key) => sum + fieldConfidence[key], 0) / extractedFields.length;
    const requiredCoverage =
      (REQUIRED_EMPLOYEE_EXTRACTION_FIELDS.length - missingRequiredFields.length) /
      REQUIRED_EMPLOYEE_EXTRACTION_FIELDS.length;
    confidenceScore = Number(
      Math.min(0.99, Math.max(0.05, avgExtractedConfidence * 0.55 + requiredCoverage * 0.45)).toFixed(2)
    );
  }

  return {
    firstNameAr,
    lastNameAr,
    firstNameEn,
    lastNameEn,
    nationalIdOrIqama,
    jobTitleAr,
    jobTitleEn,
    departmentId,
    departmentName,
    basicSalary,
    housingAllowance,
    transportAllowance,
    otherAllowances,
    totalSalary: basicSalary + housingAllowance + transportAllowance + otherAllowances,
    nationality,
    phone,
    email,
    gender,
    maritalStatus,
    birthDate,
    hireDate,
    contractType: "full_time",
    status: "probation",
    workLocationId: "",
    subsidiaryId: "",
    employeeNo,
    rawText: source,
    confidenceScore,
    extractedFields,
    fieldConfidence,
    missingRequiredFields,
    requiresHumanReview: true,
  };
}

/**
 * Performs client-side OCR on an image file or data URL using Tesseract.js.
 * Returns an explicit failure result (success: false, extractedDraft: null) whenever OCR fails
 * or yields empty/unreadable text — never fabricates a fallback employee draft.
 */
export async function performEmployeeOCR(
  imageSource: File | Blob | string,
  onProgress?: (progressPct: number, statusText: string) => void
): Promise<OCROutputResult> {
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    if (!imageSource || (typeof imageSource === "string" && imageSource.trim().length === 0)) {
      return {
        success: false,
        rawText: "",
        confidence: 0,
        extractedDraft: null,
        fields: [],
        error: "لم يتم توفير صورة أو مستند صالح للمسح الضوئي.",
      };
    }

    if (onProgress) onProgress(15, "جاري تهيئة محرك المعالجة والذكاء البصري...");

    // Create worker with Arabic and English language support
    worker = await createWorker(["ara", "eng"], 1, {
      logger: (m) => {
        if (m.status === "recognizing text" && onProgress) {
          const pct = Math.round(20 + (m.progress || 0) * 75);
          onProgress(pct, `جاري قراءة واستخراج النصوص العربية والإنجليزية (${pct}%)...`);
        }
      },
    });

    if (onProgress) onProgress(40, "جاري مسح ومعالجة الصورة واستخراج الكلمات...");
    const ret = await worker.recognize(imageSource);
    const rawText = (ret.data.text || "").trim();
    const rawConfidence = Number.isFinite(ret.data.confidence) ? Math.round(ret.data.confidence) : 0;

    if (rawText.length < 3) {
      return {
        success: false,
        rawText,
        confidence: rawConfidence,
        extractedDraft: null,
        fields: [],
        error:
          "لم يتمكن محرك المسح الضوئي (OCR) من قراءة نص واضح من الصورة. يرجى استخدام صورة عالية الوضوح أو إدخال بيانات الموظف يدوياً.",
      };
    }

    if (onProgress) onProgress(95, "جاري هيكلة وتصنيف بيانات الموظف المستخرجة...");

    const documentText = rawText.split(/\r?\n/).map((line) => line.trim()).join("\n");
    const fields = Object.values(employeeDocumentFields).map(({ label, pattern }) => ({
      label,
      value: documentText.match(pattern)?.[1]?.trim() ?? "",
    }));
    const extractedDraft = parseEmployeeDetailsFromText(rawText);

    if (extractedDraft.extractedFields.length === 0) {
      return {
        success: false,
        rawText,
        confidence: rawConfidence,
        extractedDraft: null,
        fields,
        error:
          "تم قراءة نص من الصورة لكن لم يتم التعرف على حقول موظف صالحة (مثل الاسم أو الهوية أو الراتب). يرجى التحقق من المستند أو إدخال البيانات يدوياً للمراجعة.",
      };
    }

    if (onProgress) onProgress(100, "تم استخراج البيانات المتاحة وبانتظار مراجعة الموارد البشرية.");

    return {
      success: true,
      rawText,
      confidence: rawConfidence,
      extractedDraft,
      fields,
    };
  } catch (err: unknown) {
    console.warn("Tesseract OCR extraction failed:", err);
    const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
    return {
      success: false,
      rawText: "",
      confidence: 0,
      extractedDraft: null,
      fields: [],
      error: `تعذر إتمام المسح الضوئي للصورة${detail}. لم يتم إنشاء أي بيانات افتراضية — يرجى المحاولة مرة أخرى أو إدخال بيانات الموظف يدوياً.`,
    };
  } finally {
    await worker?.terminate().catch(() => {
      // Worker cleanup must not mask the recognition result or failure.
    });
  }
}
