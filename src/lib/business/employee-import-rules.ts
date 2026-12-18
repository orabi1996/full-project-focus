/** Pure validation rules for Excel employee import (shared by browser preview and server). */

export type ImportRowInput = Record<string, unknown>;

export const IMPORT_COLUMNS = [
  { key: "employee_no", ar: "الرقم الوظيفي", required: true },
  { key: "full_name", ar: "الاسم الكامل", required: true },
  { key: "job_title", ar: "المسمى الوظيفي", required: true },
  { key: "department", ar: "القسم", required: false },
  { key: "email", ar: "البريد الإلكتروني", required: false },
  { key: "phone", ar: "الجوال", required: false },
  { key: "national_id_or_iqama", ar: "رقم الهوية أو الإقامة", required: false },
  { key: "nationality", ar: "الجنسية", required: false },
  { key: "gender", ar: "الجنس", required: false },
  { key: "birth_date", ar: "تاريخ الميلاد", required: false },
  { key: "hire_date", ar: "تاريخ التعيين", required: true },
  { key: "contract_type", ar: "نوع العقد", required: false },
  { key: "basic_salary", ar: "الراتب الأساسي", required: true },
  { key: "total_salary", ar: "إجمالي الراتب", required: false },
  { key: "iban", ar: "الآيبان", required: false },
  { key: "bank_name", ar: "البنك", required: false },
  { key: "first_name_ar", ar: "الاسم الأول بالعربية", required: false },
  { key: "last_name_ar", ar: "اسم العائلة بالعربية", required: false },
  { key: "first_name_en", ar: "الاسم الأول بالإنجليزية", required: false },
  { key: "last_name_en", ar: "اسم العائلة بالإنجليزية", required: false },
  { key: "work_email", ar: "البريد الوظيفي", required: false },
  { key: "personal_email", ar: "البريد الشخصي", required: false },
  { key: "marital_status", ar: "الحالة الاجتماعية", required: false },
  { key: "housing_allowance", ar: "بدل السكن", required: false },
  { key: "transport_allowance", ar: "بدل النقل", required: false },
  { key: "other_allowances", ar: "بدلات أخرى", required: false },
] as const;

export function templateHeaders() {
  return IMPORT_COLUMNS.map(c => c.required ? c.ar + " *" : c.ar);
}


const AR_TO_KEY = new Map<string, string>(IMPORT_COLUMNS.flatMap((c) => [[c.ar, c.key], [c.key, c.key]]));

/** Map a sheet row (Arabic or English headers) to canonical keys. */
export function normalizeRowKeys(row: Record<string, unknown>): ImportRowInput {
  const out: ImportRowInput = {};
  for (const [k, v] of Object.entries(row)) {
    const key = AR_TO_KEY.get(k.trim().replace(/\s*\*$/, ""));
    if (key) out[key] = v;
  }
  return out;
}

function toDigits(s: string) {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}
function str(v: unknown) {
  return v === null || v === undefined ? "" : toDigits(String(v)).trim();
}
export function parseDate(v: unknown): string | null {
  const date = dateText(v);
  if (!date) return null;
  const stamp = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0,10) === date ? date : null;
}
function dateText(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" && v > 1000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  if (v instanceof Date && !isNaN(v.getTime())) return [v.getFullYear(), String(v.getMonth()+1).padStart(2,"0"), String(v.getDate()).padStart(2,"0")].join("-");
  const s = str(v).replace(/\//g, "-");
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
function num(v: unknown): number | null {
  const s = str(v).replace(/[,٬\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const GENDER: Record<string, string> = { ذكر: "male", انثى: "female", أنثى: "female", male: "male", female: "female" };
const MARITAL: Record<string, string> = { أعزب: "single", عزباء: "single", متزوج: "married", متزوجة: "married", مطلق: "divorced", مطلقة: "divorced", أرمل: "widowed", أرملة: "widowed", single: "single", married: "married", divorced: "divorced", widowed: "widowed" };
const CONTRACT: Record<string, string> = { "دوام كامل": "full_time", "دوام جزئي": "part_time", متعاقد: "contractor", موسمي: "seasonal", متدرب: "internship", full_time:"full_time", part_time:"part_time", contractor:"contractor", seasonal:"seasonal", internship:"internship", "غير محدد": "indefinite", محدد: "fixed", indefinite: "indefinite", fixed: "fixed" };

export interface ValidRow {
  row: number;
  department: string;
  record: Record<string, unknown>;
}

export function validateImportRows(
  rows: ImportRowInput[],
  ctx: { existingNos?: Set<string>; existingIds?: Set<string> } = {},
) {
  const valid: ValidRow[] = [];
  const errors: { row: number; message: string }[] = [];
  const seenNos = new Set<string>();
  const seenIds = new Set<string>();

  rows.forEach((raw, idx) => {
    const row = typeof raw.__sheetRow === "number" && Number.isSafeInteger(raw.__sheetRow) && raw.__sheetRow >= 2 ? raw.__sheetRow : idx + 2; // Excel row number (header is row 1)
    const problems: string[] = [];
    const employeeNo = str(raw.employee_no);
    const first = str(raw.first_name_ar), last = str(raw.last_name_ar);
    const fullName = str(raw.full_name).replace(/\s+/g, " ") || [first, last].filter(Boolean).join(" ");
    const parts = fullName.split(" ");
    const workEmail = str(raw.work_email), personalEmail = str(raw.personal_email);
    const marital = str(raw.marital_status).toLowerCase();
    const contract = str(raw.contract_type).toLowerCase();
    const gender = str(raw.gender).toLowerCase();
    if ((first || last) && (!first || !last || fullName !== (first + " " + last).replace(/\s+/g, " "))) problems.push("أكمل الاسم الأول والعائلة وتأكد من توافقهما مع الاسم الكامل");
    if (marital && !Object.prototype.hasOwnProperty.call(MARITAL, marital)) problems.push("الحالة الاجتماعية غير معروفة");
    if (contract && !Object.prototype.hasOwnProperty.call(CONTRACT, contract)) problems.push("نوع العقد غير معروف");
    if (gender && !Object.prototype.hasOwnProperty.call(GENDER, gender)) problems.push("الجنس غير معروف");
    if ([workEmail, personalEmail].some(e => e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))) problems.push("البريد الوظيفي أو الشخصي غير صحيح");
    const jobTitle = str(raw.job_title);
    const hireDate = parseDate(raw.hire_date);
    const basic = num(raw.basic_salary);
    const total = num(raw.total_salary);
    const amounts: Record<string, number> = {};
    for (const field of ["housing_allowance", "transport_allowance", "other_allowances"]) {
      if (!str(raw[field])) continue;
      const amount = num(raw[field]);
      if (amount === null || amount < 0) problems.push("البدلات يجب أن تكون أرقامًا غير سالبة");
      else amounts[field] = amount;
    }
    const calculated = Math.round(((basic ?? 0) + Object.values(amounts).reduce((a,b) => a + b, 0)) * 100) / 100;
    if (Object.keys(amounts).length && total !== null && Math.abs(calculated - total) > 0.001)
      problems.push("الإجمالي لا يساوي الأساسي والبدلات");
    const nid = str(raw.national_id_or_iqama);
    const email = str(raw.email);
    const iban = str(raw.iban).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const birth = raw.birth_date ? parseDate(raw.birth_date) : null;

    if (birth && hireDate && birth >= hireDate) problems.push("تاريخ التعيين يجب أن يكون بعد تاريخ الميلاد");
    if (workEmail && email && workEmail.toLowerCase() !== email.toLowerCase()) problems.push("البريد الوظيفي لا يطابق البريد الإلكتروني");
    if (!employeeNo) problems.push("الرقم الوظيفي مطلوب");
    if (!fullName) problems.push("الاسم مطلوب");
    if (!jobTitle) problems.push("المسمى الوظيفي مطلوب");
    if (!hireDate) problems.push("تاريخ التعيين غير صحيح");
    if (basic === null || basic < 0) problems.push("الراتب الأساسي غير صحيح");
    if (str(raw.total_salary) && total === null) problems.push("إجمالي الراتب غير صحيح");
    if (total !== null && basic !== null && total < basic) problems.push("إجمالي الراتب أقل من الأساسي");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push("البريد غير صحيح");
    if (nid && !/^[12]\d{9}$/.test(nid)) problems.push("رقم الهوية/الإقامة يجب أن يكون 10 أرقام ويبدأ بـ1 أو 2");
    if (iban && !/^SA\d{22}$/.test(iban)) problems.push("الآيبان يجب أن يبدأ بـSA ويتكون من 24 خانة");
    if (raw.birth_date && !birth) problems.push("تاريخ الميلاد غير صحيح");
    if (employeeNo && (seenNos.has(employeeNo) || ctx.existingNos?.has(employeeNo))) problems.push("الرقم الوظيفي مكرر");
    if (nid && (seenIds.has(nid) || ctx.existingIds?.has(nid))) problems.push("رقم الهوية مكرر");

    if (problems.length) {
      errors.push({ row, message: problems.join("، ") });
      return;
    }
    seenNos.add(employeeNo);
    if (nid) seenIds.add(nid);
    valid.push({
      row,
      department: str(raw.department),
      record: {
        employee_no: employeeNo,
        full_name: fullName,
        job_title: jobTitle,
        first_name_ar: first || parts[0],
        last_name_ar: last || parts.slice(1).join(" ") || null,
        first_name_en: str(raw.first_name_en) || null,
        last_name_en: str(raw.last_name_en) || null,
        personal_email: personalEmail || null,
        work_email: workEmail || email || null,
        marital_status: MARITAL[marital] ?? null,
        email: email || workEmail || null,
        phone: str(raw.phone) || null,
        national_id_or_iqama: nid || null,
        nationality: str(raw.nationality) || null,
        gender: GENDER[gender] ?? null,
        birth_date: birth,
        hire_date: hireDate,
        contract_type: CONTRACT[contract] ?? "indefinite",
        basic_salary: basic,
        metadata: {
          housingAllowance: amounts.housing_allowance ?? 0,
          transportAllowance: amounts.transport_allowance ?? 0,
          otherAllowances: amounts.other_allowances ?? 0,
        },
        total_salary: total ?? calculated,
        iban: iban || null,
        bank_name: str(raw.bank_name) || null,
        status: "active",
      },
    });
  });
  return { valid, errors };
}
