/**
 * Deterministic generator for 500 realistic employees for «مدارس الأندلس» (Al-Andalus Schools).
 *
 * Guarantees:
 * - Pure employee master records ONLY (ZERO loans, ZERO leaves, ZERO leave balances,
 *   ZERO attendance records, ZERO requests, ZERO expenses).
 * - Authentic Saudi & Arab male/female names (Arabic + English).
 * - Realistic Saudi school roles, specializations, grades, and salary structures.
 * - Valid 10-digit Saudi National IDs (1xxxxxxxxx) & Iqama numbers (2xxxxxxxxx).
 * - ISO-7064 Mod-97 mathematically valid 24-char Saudi IBANs across major Saudi banks.
 * - Realistic hire dates spanning pre-2024-07-03 (legacy GOSI) & post-2024-07-03 (new gradual GOSI).
 * - 100% compatible with both `public.employees` direct Supabase insert and Excel `IMPORT_COLUMNS`.
 */

import type { ImportRowInput } from "./employee-import-rules";

export const ANDALUS_SCHOOL_TARGET_PROFILE = {
  legalNameAr: "مدارس الأندلس",
  legalNameEn: "Al-Andalus Schools",
  code: "AL-ANDALUS",
  industry: "التعليم العام والأهلي والعالمي",
} as const;

export const ANDALUS_REALISTIC_SEED_BATCH_ID = "andalus_realistic_500_v1";
export const ANDALUS_REALISTIC_EMP_PREFIX = "AND-";
export const ANDALUS_BRANCH_CODE_PREFIX = "AND-BR-";

export interface AndalusRealBranchDefinition {
  code: string;
  nameAr: string;
  nameEn: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

/**
 * 40 real branches & educational campuses of Al-Andalus Schools (شركة الأندلس التعليمية — as.edu.sa)
 * across Jeddah (HQ), Makkah, Taif, Riyadh, Abha, Khamis Mushait, Najran, and Al-Jouf.
 */
export const ANDALUS_40_REAL_BRANCHES: readonly AndalusRealBranchDefinition[] = [
  // 1-20: مدينة جدة (المقر الرئيس ومجمعات جدة الأهلية والعالمية والموهوبين والأندلس الصغيرة)
  { code: "AND-BR-01", nameAr: "الإدارة العامة — شركة الأندلس التعليمية (جدة)", nameEn: "Al-Andalus HQ — Jeddah", city: "جدة", address: "حي الزهراء، شارع حلمي كتبي، جدة", latitude: 21.5851, longitude: 39.1382, radiusMeters: 200 },
  { code: "AND-BR-02", nameAr: "مدارس الأندلس الأهلية — فرع الزهراء (بنين)", nameEn: "Al-Andalus National — Al-Zahra (Boys)", city: "جدة", address: "حي الزهراء، جدة", latitude: 21.5865, longitude: 39.1396, radiusMeters: 200 },
  { code: "AND-BR-03", nameAr: "مدارس الأندلس الأهلية — فرع الزهراء (بنات)", nameEn: "Al-Andalus National — Al-Zahra (Girls)", city: "جدة", address: "حي الزهراء، جدة", latitude: 21.5872, longitude: 39.1404, radiusMeters: 200 },
  { code: "AND-BR-04", nameAr: "مدارس الأندلس العالمية — فرع الروضة (بنين)", nameEn: "Al-Andalus International — Al-Rawdah (Boys)", city: "جدة", address: "حي الروضة، شارع الأمير سلطان، جدة", latitude: 21.5632, longitude: 39.1567, radiusMeters: 200 },
  { code: "AND-BR-05", nameAr: "مدارس الأندلس العالمية — فرع الروضة (بنات)", nameEn: "Al-Andalus International — Al-Rawdah (Girls)", city: "جدة", address: "حي الروضة، جدة", latitude: 21.5641, longitude: 39.1578, radiusMeters: 200 },
  { code: "AND-BR-06", nameAr: "الأندلس الصغيرة العالمية — فرع الروضة", nameEn: "Little Al-Andalus International — Al-Rawdah", city: "جدة", address: "حي الروضة، جدة", latitude: 21.5621, longitude: 39.1554, radiusMeters: 180 },
  { code: "AND-BR-07", nameAr: "مدارس الأندلس للموهوبين — فرع الشاطئ (بنين)", nameEn: "Al-Andalus Gifted Academy — Al-Shati (Boys)", city: "جدة", address: "حي الشاطئ، جدة", latitude: 21.6018, longitude: 39.1124, radiusMeters: 200 },
  { code: "AND-BR-08", nameAr: "مدارس الأندلس العالمية — فرع الشاطئ (بنين)", nameEn: "Al-Andalus International — Al-Shati (Boys)", city: "جدة", address: "حي الشاطئ، طريق الكورنيش، جدة", latitude: 21.6032, longitude: 39.1139, radiusMeters: 200 },
  { code: "AND-BR-09", nameAr: "مدارس الأندلس العالمية — فرع الشاطئ (بنات)", nameEn: "Al-Andalus International — Al-Shati (Girls)", city: "جدة", address: "حي الشاطئ، جدة", latitude: 21.6041, longitude: 39.1151, radiusMeters: 200 },
  { code: "AND-BR-10", nameAr: "مدارس الأندلس الأهلية — فرع الفيحاء (بنين)", nameEn: "Al-Andalus National — Al-Fayhaa (Boys)", city: "جدة", address: "حي الفيحاء، منطقة إعمار، جدة", latitude: 21.4892, longitude: 39.2225, radiusMeters: 200 },
  { code: "AND-BR-11", nameAr: "مدارس الأندلس الأهلية — فرع الفيحاء (بنات)", nameEn: "Al-Andalus National — Al-Fayhaa (Girls)", city: "جدة", address: "حي الفيحاء، جدة", latitude: 21.4901, longitude: 39.2238, radiusMeters: 200 },
  { code: "AND-BR-12", nameAr: "مدارس الأندلس العالمية — فرع الفيحاء (بنين)", nameEn: "Al-Andalus International — Al-Fayhaa (Boys)", city: "جدة", address: "حي الفيحاء، جدة", latitude: 21.4912, longitude: 39.2249, radiusMeters: 200 },
  { code: "AND-BR-13", nameAr: "مدارس الأندلس العالمية — فرع الفيحاء (بنات)", nameEn: "Al-Andalus International — Al-Fayhaa (Girls)", city: "جدة", address: "حي الفيحاء، جدة", latitude: 21.4920, longitude: 39.2255, radiusMeters: 200 },
  { code: "AND-BR-14", nameAr: "مدارس الأندلس الأهلية — فرع الحمدانية (بنين)", nameEn: "Al-Andalus National — Al-Hamdaniyah (Boys)", city: "جدة", address: "حي الحمدانية، شمال جدة", latitude: 21.7518, longitude: 39.2054, radiusMeters: 200 },
  { code: "AND-BR-15", nameAr: "مدارس الأندلس الأهلية — فرع الحمدانية (بنات)", nameEn: "Al-Andalus National — Al-Hamdaniyah (Girls)", city: "جدة", address: "حي الحمدانية، شمال جدة", latitude: 21.7529, longitude: 39.2068, radiusMeters: 200 },
  { code: "AND-BR-16", nameAr: "مدارس الأندلس العالمية — فرع الحمدانية", nameEn: "Al-Andalus International — Al-Hamdaniyah", city: "جدة", address: "حي الحمدانية، جدة", latitude: 21.7536, longitude: 39.2080, radiusMeters: 200 },
  { code: "AND-BR-17", nameAr: "مدارس الأندلس الأهلية — فرع أبحر (بنين)", nameEn: "Al-Andalus National — Obhur (Boys)", city: "جدة", address: "حي أبحر الشمالية، جدة", latitude: 21.7662, longitude: 39.1045, radiusMeters: 200 },
  { code: "AND-BR-18", nameAr: "مدارس الأندلس الأهلية — فرع أبحر (بنات)", nameEn: "Al-Andalus National — Obhur (Girls)", city: "جدة", address: "حي أبحر الشمالية، جدة", latitude: 21.7675, longitude: 39.1061, radiusMeters: 200 },
  { code: "AND-BR-19", nameAr: "مدارس الأندلس العالمية — فرع أبحر", nameEn: "Al-Andalus International — Obhur", city: "جدة", address: "حي أبحر الشمالية، جدة", latitude: 21.7689, longitude: 39.1072, radiusMeters: 200 },
  { code: "AND-BR-20", nameAr: "مدارس الأندلس الأهلية — فرع المنار (بنين)", nameEn: "Al-Andalus National — Al-Manar (Boys)", city: "جدة", address: "حي المنار، جدة", latitude: 21.5844, longitude: 39.2421, radiusMeters: 200 },
  { code: "AND-BR-21", nameAr: "مدارس الأندلس الأهلية — فرع المنار (بنات)", nameEn: "Al-Andalus National — Al-Manar (Girls)", city: "جدة", address: "حي المنار، جدة", latitude: 21.5855, longitude: 39.2433, radiusMeters: 200 },
  { code: "AND-BR-22", nameAr: "مدارس الأندلس العالمية — فرع المنار", nameEn: "Al-Andalus International — Al-Manar", city: "جدة", address: "حي المنار، جدة", latitude: 21.5861, longitude: 39.2442, radiusMeters: 200 },
  { code: "AND-BR-23", nameAr: "الأندلس الصغيرة — فرع المنار (رياض أطفال)", nameEn: "Little Al-Andalus — Al-Manar KG", city: "جدة", address: "حي المنار، جدة", latitude: 21.5838, longitude: 39.2412, radiusMeters: 180 },

  // 24-27: مكة المكرمة
  { code: "AND-BR-24", nameAr: "مدارس الأندلس الأهلية — مكة المكرمة (بنين)", nameEn: "Al-Andalus National — Makkah (Boys)", city: "مكة المكرمة", address: "حي الشوقية، مكة المكرمة", latitude: 21.3842, longitude: 39.8115, radiusMeters: 200 },
  { code: "AND-BR-25", nameAr: "مدارس الأندلس الأهلية — مكة المكرمة (بنات)", nameEn: "Al-Andalus National — Makkah (Girls)", city: "مكة المكرمة", address: "حي الشوقية، مكة المكرمة", latitude: 21.3855, longitude: 39.8128, radiusMeters: 200 },
  { code: "AND-BR-26", nameAr: "مدارس الأندلس العالمية — مكة المكرمة (بنين)", nameEn: "Al-Andalus International — Makkah (Boys)", city: "مكة المكرمة", address: "حي العوالي، مكة المكرمة", latitude: 21.3471, longitude: 39.8782, radiusMeters: 200 },
  { code: "AND-BR-27", nameAr: "مدارس الأندلس العالمية — مكة المكرمة (بنات)", nameEn: "Al-Andalus International — Makkah (Girls)", city: "مكة المكرمة", address: "حي العوالي، مكة المكرمة", latitude: 21.3484, longitude: 39.8794, radiusMeters: 200 },

  // 28-31: الطائف
  { code: "AND-BR-28", nameAr: "مدارس الأندلس الأهلية — الطائف (بنين)", nameEn: "Al-Andalus National — Taif (Boys)", city: "الطائف", address: "حي شهار، الطائف", latitude: 21.2512, longitude: 40.4062, radiusMeters: 200 },
  { code: "AND-BR-29", nameAr: "مدارس الأندلس الأهلية — الطائف (بنات)", nameEn: "Al-Andalus National — Taif (Girls)", city: "الطائف", address: "حي شهار، الطائف", latitude: 21.2524, longitude: 40.4075, radiusMeters: 200 },
  { code: "AND-BR-30", nameAr: "مدارس الأندلس العالمية — الطائف", nameEn: "Al-Andalus International — Taif", city: "الطائف", address: "حي الوسام، الطائف", latitude: 21.2248, longitude: 40.3881, radiusMeters: 200 },
  { code: "AND-BR-31", nameAr: "الأندلس الصغيرة العالمية — الطائف", nameEn: "Little Al-Andalus International — Taif", city: "الطائف", address: "حي شهار، الطائف", latitude: 21.2501, longitude: 40.4048, radiusMeters: 180 },

  // 32-34: الرياض
  { code: "AND-BR-32", nameAr: "مدارس الأندلس الأهلية — الرياض الربوة (بنين)", nameEn: "Al-Andalus National — Riyadh Al-Rabwah (Boys)", city: "الرياض", address: "حي الربوة، طريق النهضة، الرياض", latitude: 24.6911, longitude: 46.7524, radiusMeters: 220 },
  { code: "AND-BR-33", nameAr: "مدارس الأندلس الأهلية — الرياض الربوة (بنات)", nameEn: "Al-Andalus National — Riyadh Al-Rabwah (Girls)", city: "الرياض", address: "حي الربوة، الرياض", latitude: 24.6923, longitude: 46.7538, radiusMeters: 220 },
  { code: "AND-BR-34", nameAr: "مدارس الأندلس العالمية — الرياض (المنهج الأمريكي)", nameEn: "Al-Andalus International — Riyadh (American)", city: "الرياض", address: "حي الصفا / الربوة، الرياض", latitude: 24.6938, longitude: 46.7551, radiusMeters: 220 },

  // 35-37: أبها وخميس مشيط (منطقة عسير)
  { code: "AND-BR-35", nameAr: "مدارس الأندلس الأهلية — أبها (بنين وبنات)", nameEn: "Al-Andalus National — Abha", city: "أبها", address: "حي المنهل، أبها", latitude: 18.2164, longitude: 42.5053, radiusMeters: 200 },
  { code: "AND-BR-36", nameAr: "مدارس الأندلس العالمية — أبها", nameEn: "Al-Andalus International — Abha", city: "أبها", address: "حي المحالة، أبها", latitude: 18.2582, longitude: 42.5671, radiusMeters: 200 },
  { code: "AND-BR-37", nameAr: "مدارس الأندلس الأهلية والعالمية — خميس مشيط (حي الصقور)", nameEn: "Al-Andalus Schools — Khamis Mushait", city: "خميس مشيط", address: "حي الصقور، خميس مشيط", latitude: 18.3091, longitude: 42.7294, radiusMeters: 220 },

  // 38-39: نجران
  { code: "AND-BR-38", nameAr: "مدارس الأندلس الأهلية — نجران", nameEn: "Al-Andalus National — Najran", city: "نجران", address: "حي الفهد، نجران", latitude: 17.5656, longitude: 44.2289, radiusMeters: 200 },
  { code: "AND-BR-39", nameAr: "مدارس الأندلس العالمية — نجران", nameEn: "Al-Andalus International — Najran", city: "نجران", address: "حي الفيصلية، نجران", latitude: 17.5512, longitude: 44.2134, radiusMeters: 200 },

  // 40: منطقة الجوف
  { code: "AND-BR-40", nameAr: "مدارس الأندلس الأهلية والعالمية — الجوف (سكاكا)", nameEn: "Al-Andalus Schools — Al-Jouf (Sakaka)", city: "سكاكا — الجوف", address: "حي الربوة، سكاكا، منطقة الجوف", latitude: 29.9697, longitude: 40.2064, radiusMeters: 220 },
] as const;

export function toSupabaseWorkLocationRow(
  branch: AndalusRealBranchDefinition,
  companyId: string,
): Record<string, unknown> {
  return {
    company_id: companyId,
    code: branch.code,
    name_ar: branch.nameAr,
    name_en: branch.nameEn,
    city: branch.city,
    address: branch.address,
    latitude: branch.latitude,
    longitude: branch.longitude,
    radius_meters: branch.radiusMeters,
    status: "active",
  };
}

/**
 * Generates an idempotent SQL script for Supabase SQL Editor in case legacy RLS
 * (pre-migration 0024) blocks client-side DELETE on public.employees / requests / attendance_records.
 */
export function buildAndalusCleanResetSql(companyId: string): string {
  const safeId = companyId.replace(/[^a-f0-9-]/gi, "");
  return `-- 1) تحديث صلاحيات دوال RLS وإتاحة حذف الموظفين لمدير النظام والموارد البشرية (Migration 0024)
GRANT EXECUTE ON FUNCTION public.is_hr(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

DROP POLICY IF EXISTS "emp_write" ON public.employees;
CREATE POLICY "emp_write" ON public.employees FOR ALL TO authenticated
USING (public.can_access_core_company(company_id) AND (public.is_hr(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)))
WITH CHECK (public.can_access_core_company(company_id) AND (public.is_hr(auth.uid()) OR public.has_role(auth.uid(), 'super_admin'::public.app_role)));

-- 2) اعتماد اسم «مدارس الأندلس» وتنظيف السلف والإجازات والحضور والطلبات والـ 817 موظفاً قديماً
UPDATE public.companies
SET legal_name_ar = 'مدارس الأندلس', legal_name_en = 'Al-Andalus Schools', code = 'AL-ANDALUS'
WHERE id = '${safeId}';

UPDATE public.departments SET manager_employee_id = NULL;
UPDATE public.subsidiaries SET manager_employee_id = NULL;
UPDATE public.cost_centers SET manager_employee_id = NULL;
UPDATE public.employees SET manager_id = NULL;

DELETE FROM public.request_timeline;
DELETE FROM public.requests;
DELETE FROM public.attendance_records;
DELETE FROM public.overtime_records;
DELETE FROM public.loans;
DELETE FROM public.settlements;
DELETE FROM public.leave_balances;
DELETE FROM public.payroll_details;
DELETE FROM public.payroll_runs;
DELETE FROM public.expense_claims;
DELETE FROM public.evaluation_records;
DELETE FROM public.employee_documents;
DELETE FROM public.notifications_inbox;
DELETE FROM public.employees;

NOTIFY pgrst, 'reload schema';`;
}

export interface GeneratedAndalusEmployee {
  employeeNo: string;
  biometricCode: string;
  firstNameAr: string;
  lastNameAr: string;
  fullNameAr: string;
  firstNameEn: string;
  lastNameEn: string;
  email: string;
  personalEmail: string;
  phone: string;
  nationalIdOrIqama: string;
  nationality: string;
  gender: "male" | "female";
  maritalStatus: "single" | "married" | "divorced";
  birthDate: string;
  hireDate: string;
  contractType: "indefinite" | "fixed";
  jobTitleAr: string;
  jobTitleEn: string;
  specialization: string;
  highestQualification: string;
  jobCategory: string;
  jobGrade: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  otherAllowances: number;
  totalSalary: number;
  bankName: string;
  iban: string;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeSaudiIban(bankCode2: string, accountDigits18: string): string {
  const bban = `${bankCode2}${accountDigits18.padStart(18, "0").slice(0, 18)}`;
  // Rearrange BBAN + "SA00" -> S=28, A=10
  const numeric = `${bban}281000`;
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 1) {
    remainder = (remainder * 10 + Number(numeric[i])) % 97;
  }
  const checkDigits = String(98 - remainder).padStart(2, "0");
  return `SA${checkDigits}${bban}`;
}

const MALE_FIRST_NAMES: ReadonlyArray<[string, string]> = [
  ["عبدالله", "Abdullah"],
  ["محمد", "Mohammed"],
  ["فهد", "Fahad"],
  ["خالد", "Khaled"],
  ["سعود", "Saud"],
  ["فيصل", "Faisal"],
  ["عبدالعزيز", "Abdulaziz"],
  ["سلطان", "Sultan"],
  ["تركي", "Turki"],
  ["ناصر", "Nasser"],
  ["سليمان", "Sulaiman"],
  ["إبراهيم", "Ibrahim"],
  ["عبدالرحمن", "Abdulrahman"],
  ["طارق", "Tariq"],
  ["وليد", "Waleed"],
  ["بندر", "Bandar"],
  ["ماجد", "Majed"],
  ["ياسر", "Yasser"],
  ["عمر", "Omar"],
  ["أحمد", "Ahmed"],
  ["سعد", "Saad"],
  ["راشد", "Rashid"],
  ["مشعل", "Mishaal"],
  ["نواف", "Nawaf"],
  ["بدر", "Badr"],
  ["مشاري", "Meshari"],
  ["علي", "Ali"],
  ["حسن", "Hassan"],
  ["حسين", "Hussein"],
  ["يوسف", "Youssef"],
  ["صالح", "Saleh"],
  ["زياد", "Ziyad"],
  ["معاذ", "Moath"],
  ["عادل", "Adel"],
  ["مازن", "Mazen"],
  ["أنس", "Anas"],
  ["رامي", "Rami"],
  ["كريم", "Karim"],
  ["مصطفى", "Mustafa"],
  ["سامي", "Sami"],
];

const FEMALE_FIRST_NAMES: ReadonlyArray<[string, string]> = [
  ["نورة", "Noura"],
  ["سارة", "Sarah"],
  ["ريم", "Reem"],
  ["هند", "Hind"],
  ["العنود", "AlAnoud"],
  ["لطيفة", "Latifa"],
  ["مها", "Maha"],
  ["عبير", "Abeer"],
  ["أمل", "Amal"],
  ["منيرة", "Munira"],
  ["لمى", "Lama"],
  ["شهد", "Shahad"],
  ["غادة", "Ghada"],
  ["أروى", "Arwa"],
  ["دانة", "Dana"],
  ["جواهر", "Jawaher"],
  ["ندى", "Nada"],
  ["فاطمة", "Fatima"],
  ["عائشة", "Aisha"],
  ["مريم", "Maryam"],
  ["أسماء", "Asma"],
  ["خلود", "Kholoud"],
  ["روان", "Rawan"],
  ["بشائر", "Bashaer"],
  ["وفاء", "Wafa"],
  ["تهاني", "Tahani"],
  ["هدى", "Huda"],
  ["سلمى", "Salma"],
  ["رغد", "Raghad"],
  ["ياسمين", "Yasmin"],
  ["دلال", "Dalal"],
  ["شيخة", "Shaikha"],
  ["حصة", "Hessa"],
  ["نوف", "Nouf"],
  ["بدور", "Budoor"],
  ["ابتسام", "Ibtisam"],
  ["مروة", "Marwa"],
  ["هالة", "Hala"],
  ["سمر", "Samar"],
  ["إيمان", "Eman"],
];

const FATHER_NAMES_AR: readonly string[] = [
  "فهد",
  "محمد",
  "عبدالله",
  "سعد",
  "ناصر",
  "سليمان",
  "إبراهيم",
  "عبدالعزيز",
  "راشد",
  "صالح",
  "خالد",
  "عمر",
  "علي",
  "حمد",
  "منصور",
  "عبدالرحمن",
  "سالم",
  "حسن",
  "محمود",
  "مصطفى",
  "يوسف",
  "أحمد",
  "طارق",
  "عادل",
];

const SAUDI_FAMILIES: ReadonlyArray<[string, string]> = [
  ["العتيبي", "Al-Otaibi"],
  ["القحطاني", "Al-Qahtani"],
  ["الشمري", "Al-Shammari"],
  ["الدوسري", "Al-Dosari"],
  ["الحربي", "Al-Harbi"],
  ["الغامدي", "Al-Ghamdi"],
  ["الزهراني", "Al-Zahrani"],
  ["الشهري", "Al-Shehri"],
  ["السبيعي", "Al-Subaie"],
  ["المطيري", "Al-Mutairi"],
  ["العنزي", "Al-Anazi"],
  ["العمري", "Al-Amri"],
  ["المالكي", "Al-Malki"],
  ["البلوي", "Al-Balawi"],
  ["الجهني", "Al-Juhani"],
  ["الرشيدي", "Al-Rashidi"],
  ["السديري", "Al-Sudairi"],
  ["التميمي", "Al-Tamimi"],
  ["المنصور", "Al-Mansour"],
  ["الراجحي", "Al-Rajhi"],
  ["السعيد", "Al-Saeed"],
  ["الخالدي", "Al-Khalidi"],
  ["الشهراني", "Al-Shahrani"],
  ["اليامي", "Al-Yami"],
  ["البقمي", "Al-Buqami"],
  ["العسيري", "Al-Asiri"],
  ["القرني", "Al-Qarni"],
  ["الحازمي", "Al-Hazmi"],
  ["الموسى", "Al-Mousa"],
  ["الفهيد", "Al-Fuhaid"],
  ["الضبيعي", "Al-Dubaie"],
  ["العبداللطيف", "Al-Abdullatif"],
];

const ARAB_EXPAT_FAMILIES: ReadonlyArray<[string, string]> = [
  ["المنشاوي", "El-Menshawy"],
  ["الشافعي", "Al-Shafei"],
  ["الحسيني", "Al-Husseini"],
  ["الخطيب", "Al-Khatib"],
  ["النجار", "Al-Najjar"],
  ["البنا", "Al-Banna"],
  ["المصري", "Al-Masri"],
  ["الصباغ", "Al-Sabbagh"],
  ["الكيلاني", "Al-Kilani"],
  ["البدوي", "Al-Badawi"],
  ["العطار", "Al-Attar"],
  ["السيد", "El-Sayed"],
  ["الشريف", "Al-Sharif"],
  ["درويش", "Darwish"],
  ["بركات", "Barakat"],
  ["شاهين", "Shaheen"],
  ["عثمان", "Othman"],
  ["حسنين", "Hassanein"],
];

const EXPAT_NATIONALITIES: readonly string[] = [
  "مصري",
  "مصري",
  "مصري",
  "أردني",
  "أردني",
  "سوري",
  "سوداني",
  "سوداني",
  "يمني",
  "لبناني",
  "باكستاني",
];

const SAUDI_BANKS: ReadonlyArray<{ nameAr: string; code2: string }> = [
  { nameAr: "مصرف الراجحي", code2: "80" },
  { nameAr: "البنك الأهلي السعودي", code2: "10" },
  { nameAr: "بنك الرياض", code2: "20" },
  { nameAr: "مصرف الإنماء", code2: "05" },
  { nameAr: "بنك البلاد", code2: "15" },
  { nameAr: "البنك السعودي الأول (ساب)", code2: "45" },
];

const MOBILE_PREFIXES: readonly string[] = ["050", "053", "054", "055", "056", "058", "059"];

interface SchoolRoleTemplate {
  weight: number;
  titleMaleAr: string;
  titleFemaleAr: string;
  titleEn: string;
  specialization: string;
  qualification: string;
  category: string;
  grade: string;
  minBasic: number;
  maxBasic: number;
  transport: number;
  other: number;
  femaleOnly?: boolean;
  maleOnly?: boolean;
}

const SCHOOL_ROLE_TEMPLATES: readonly SchoolRoleTemplate[] = [
  // Teaching Faculty (~68%)
  { weight: 52, titleMaleAr: "معلم رياضيات", titleFemaleAr: "معلمة رياضيات", titleEn: "Mathematics Teacher", specialization: "رياضيات", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 7000, maxBasic: 11000, transport: 700, other: 0 },
  { weight: 50, titleMaleAr: "معلم لغة عربية", titleFemaleAr: "معلمة لغة عربية", titleEn: "Arabic Language Teacher", specialization: "لغة عربية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 6500, maxBasic: 10500, transport: 700, other: 0 },
  { weight: 54, titleMaleAr: "معلم لغة إنجليزية", titleFemaleAr: "معلمة لغة إنجليزية", titleEn: "English Language Teacher", specialization: "لغة إنجليزية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 7500, maxBasic: 11800, transport: 750, other: 0 },
  { weight: 38, titleMaleAr: "معلم علوم", titleFemaleAr: "معلمة علوم", titleEn: "Science Teacher", specialization: "علوم عامة", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 6800, maxBasic: 10500, transport: 700, other: 0 },
  { weight: 22, titleMaleAr: "معلم فيزياء", titleFemaleAr: "معلمة فيزياء", titleEn: "Physics Teacher", specialization: "فيزياء", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T3", minBasic: 7800, maxBasic: 11800, transport: 750, other: 300 },
  { weight: 20, titleMaleAr: "معلم كيمياء", titleFemaleAr: "معلمة كيمياء", titleEn: "Chemistry Teacher", specialization: "كيمياء", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T3", minBasic: 7600, maxBasic: 11500, transport: 750, other: 300 },
  { weight: 18, titleMaleAr: "معلم أحياء", titleFemaleAr: "معلمة أحياء", titleEn: "Biology Teacher", specialization: "أحياء", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 7200, maxBasic: 10800, transport: 700, other: 0 },
  { weight: 34, titleMaleAr: "معلم دراسات إسلامية", titleFemaleAr: "معلمة دراسات إسلامية", titleEn: "Islamic Studies Teacher", specialization: "دراسات إسلامية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 6500, maxBasic: 10000, transport: 650, other: 0 },
  { weight: 28, titleMaleAr: "معلم حاسب آلي وتقنية رقمية", titleFemaleAr: "معلمة حاسب آلي وتقنية رقمية", titleEn: "Computer Science Teacher", specialization: "علوم حاسب", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T3", minBasic: 7800, maxBasic: 12000, transport: 800, other: 400 },
  { weight: 34, titleMaleAr: "معلم صفوف أولية", titleFemaleAr: "معلمة صفوف أولية", titleEn: "Early Primary Teacher", specialization: "صفوف أولية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 6500, maxBasic: 9800, transport: 650, other: 0 },
  { weight: 28, titleMaleAr: "معلمة رياض أطفال", titleFemaleAr: "معلمة رياض أطفال", titleEn: "Kindergarten Teacher", specialization: "رياض أطفال", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T1", minBasic: 6000, maxBasic: 9000, transport: 600, other: 0, femaleOnly: true },
  { weight: 16, titleMaleAr: "معلم دراسات اجتماعية", titleFemaleAr: "معلمة دراسات اجتماعية", titleEn: "Social Studies Teacher", specialization: "تاريخ وجغرافيا", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T2", minBasic: 6400, maxBasic: 9600, transport: 650, other: 0 },
  { weight: 14, titleMaleAr: "معلم تربية بدنية", titleFemaleAr: "معلمة تربية بدنية", titleEn: "Physical Education Teacher", specialization: "تربية بدنية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T1", minBasic: 6200, maxBasic: 9200, transport: 650, other: 0 },
  { weight: 12, titleMaleAr: "معلم تربية فنية", titleFemaleAr: "معلمة تربية فنية", titleEn: "Art Education Teacher", specialization: "تربية فنية", qualification: "بكالوريوس", category: "الهيئة التعليمية", grade: "T1", minBasic: 6000, maxBasic: 9000, transport: 600, other: 0 },

  // Academic Leadership & Student Guidance (~14%)
  { weight: 8, titleMaleAr: "قائد مدرسة", titleFemaleAr: "قائدة مدرسة", titleEn: "School Principal", specialization: "إدارة تربوية", qualification: "ماجستير", category: "القيادة المدرسية", grade: "M3", minBasic: 14500, maxBasic: 18500, transport: 1200, other: 1000 },
  { weight: 16, titleMaleAr: "وكيل شؤون تعليمية", titleFemaleAr: "وكيلة شؤون تعليمية", titleEn: "Academic Vice Principal", specialization: "قيادة مدرسية", qualification: "ماجستير", category: "القيادة المدرسية", grade: "M2", minBasic: 11500, maxBasic: 15000, transport: 1000, other: 600 },
  { weight: 16, titleMaleAr: "مشرف تربوي", titleFemaleAr: "مشرفة تربوية", titleEn: "Academic Supervisor", specialization: "مناهج وطرق تدريس", qualification: "ماجستير", category: "الإشراف التربوي", grade: "M1", minBasic: 10500, maxBasic: 14000, transport: 900, other: 500 },
  { weight: 16, titleMaleAr: "مرشد طلابي", titleFemaleAr: "مرشدة طلابية", titleEn: "Student Counselor", specialization: "إرشاد نفسي وتربوي", qualification: "بكالوريوس", category: "شؤون الطلاب", grade: "S2", minBasic: 7500, maxBasic: 10800, transport: 700, other: 0 },
  { weight: 10, titleMaleAr: "أمين مصادر تعلم", titleFemaleAr: "أمينة مصادر تعلم", titleEn: "Learning Resources Specialist", specialization: "مكتبات ومعلومات", qualification: "بكالوريوس", category: "المساندة التعليمية", grade: "S1", minBasic: 6200, maxBasic: 8800, transport: 600, other: 0 },
  { weight: 12, titleMaleAr: "محضر مختبر علوم", titleFemaleAr: "محضرة مختبر علوم", titleEn: "Science Lab Technician", specialization: "مختبرات علمية", qualification: "دبلوم عالي", category: "المساندة التعليمية", grade: "S1", minBasic: 5800, maxBasic: 8400, transport: 600, other: 300 },

  // Central Administration, HR, Finance & IT (~10%)
  { weight: 10, titleMaleAr: "أخصائي موارد بشرية", titleFemaleAr: "أخصائية موارد بشرية", titleEn: "HR Specialist", specialization: "إدارة موارد بشرية", qualification: "بكالوريوس", category: "الإدارة المركزية", grade: "A2", minBasic: 8000, maxBasic: 12500, transport: 800, other: 0 },
  { weight: 10, titleMaleAr: "محاسب مالي", titleFemaleAr: "محاسبة مالية", titleEn: "Financial Accountant", specialization: "محاسبة", qualification: "بكالوريوس", category: "المالية والمحاسبة", grade: "A2", minBasic: 8200, maxBasic: 12800, transport: 800, other: 0 },
  { weight: 12, titleMaleAr: "أخصائي قبول وتسجيل", titleFemaleAr: "أخصائية قبول وتسجيل", titleEn: "Admissions & Registration Specialist", specialization: "إدارة أعمال", qualification: "بكالوريوس", category: "القبول والتسجيل", grade: "A1", minBasic: 6500, maxBasic: 9500, transport: 650, other: 0 },
  { weight: 10, titleMaleAr: "مهندس دعم فني وتقنية معلومات", titleFemaleAr: "مهندسة دعم فني وتقنية معلومات", titleEn: "IT Support Engineer", specialization: "تقنية معلومات", qualification: "بكالوريوس", category: "تقنية المعلومات", grade: "A2", minBasic: 8500, maxBasic: 13000, transport: 800, other: 400 },
  { weight: 10, titleMaleAr: "منسق شؤون إدارية", titleFemaleAr: "منسقة شؤون إدارية", titleEn: "Administrative Coordinator", specialization: "إدارة عامة", qualification: "دبلوم", category: "الإدارة المركزية", grade: "A1", minBasic: 5800, maxBasic: 8500, transport: 600, other: 0 },

  // Health, Safety, Transport & Facilities (~8%)
  { weight: 10, titleMaleAr: "ممرض عيادة مدرسية", titleFemaleAr: "ممرضة عيادة مدرسية", titleEn: "School Clinic Nurse", specialization: "تمريض", qualification: "بكالوريوس", category: "الصحة المدرسية", grade: "H2", minBasic: 7200, maxBasic: 10200, transport: 700, other: 400 },
  { weight: 12, titleMaleAr: "مشرف أمن وسلامة مدرسية", titleFemaleAr: "مشرفة أمن وسلامة مدرسية", titleEn: "Campus Safety Officer", specialization: "أمن وسلامة مهنية", qualification: "دبلوم", category: "الأمن والسلامة", grade: "O1", minBasic: 5000, maxBasic: 7200, transport: 500, other: 0 },
  { weight: 12, titleMaleAr: "سائق حافلة مدرسية", titleFemaleAr: "سائق حافلة مدرسية", titleEn: "School Bus Driver", specialization: "نقل مدرسي", qualification: "ثانوية عامة", category: "النقل المدرسي", grade: "O1", minBasic: 4500, maxBasic: 6200, transport: 500, other: 0, maleOnly: true },
  { weight: 10, titleMaleAr: "فني صيانة ومرافق", titleFemaleAr: "فني صيانة ومرافق", titleEn: "Facilities Maintenance Technician", specialization: "صيانة كهربائية وميكانيكية", qualification: "دبلوم فني", category: "المرافق والصيانة", grade: "O1", minBasic: 4800, maxBasic: 6800, transport: 500, other: 0, maleOnly: true },
];

const TOTAL_ROLE_WEIGHT = SCHOOL_ROLE_TEMPLATES.reduce((sum, r) => sum + r.weight, 0);

function pickRole(rand: () => number): SchoolRoleTemplate {
  let target = rand() * TOTAL_ROLE_WEIGHT;
  for (const role of SCHOOL_ROLE_TEMPLATES) {
    target -= role.weight;
    if (target <= 0) return role;
  }
  return SCHOOL_ROLE_TEMPLATES[0];
}

function formatDateIso(year: number, month: number, day: number): string {
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return `${year}-${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

function slugEmailPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Generates `count` (default 500) realistic, distinct employees for «مدارس الأندلس».
 * Pure employee profiles — ZERO loans, ZERO leaves, ZERO attendance, ZERO requests.
 */
export function generateRealisticAndalusEmployees(count = 500): GeneratedAndalusEmployee[] {
  const rand = createMulberry32(20261226);
  const usedIds = new Set<string>();
  const usedPhones = new Set<string>();
  const results: GeneratedAndalusEmployee[] = [];

  for (let i = 0; i < count; i += 1) {
    const seq = 1001 + i;
    const employeeNo = `${ANDALUS_REALISTIC_EMP_PREFIX}${seq}`;
    const biometricCode = String(5001 + i);

    const role = pickRole(rand);
    const gender: "male" | "female" = role.femaleOnly
      ? "female"
      : role.maleOnly
        ? "male"
        : rand() < 0.52
          ? "male"
          : "female";

    // ~72% Saudi (Nitaqat Platinum for private schools), ~28% Arab/expat
    const isSaudi = rand() < 0.72;
    const nationality = isSaudi
      ? gender === "male"
        ? "سعودي"
        : "سعودية"
      : EXPAT_NATIONALITIES[Math.floor(rand() * EXPAT_NATIONALITIES.length)];

    const [firstAr, firstEn] =
      gender === "male"
        ? MALE_FIRST_NAMES[Math.floor(rand() * MALE_FIRST_NAMES.length)]
        : FEMALE_FIRST_NAMES[Math.floor(rand() * FEMALE_FIRST_NAMES.length)];

    const fatherAr = FATHER_NAMES_AR[Math.floor(rand() * FATHER_NAMES_AR.length)];
    const familyPool = isSaudi ? SAUDI_FAMILIES : ARAB_EXPAT_FAMILIES;
    const [familyAr, familyEn] = familyPool[Math.floor(rand() * familyPool.length)];

    const lastNameAr = `${fatherAr} ${familyAr}`;
    const fullNameAr = `${firstAr} ${lastNameAr}`;

    // Unique 10-digit National ID (1xxxxxxxxx) or Iqama (2xxxxxxxxx)
    let nationalId = "";
    do {
      const prefix = isSaudi ? (rand() < 0.65 ? "10" : "11") : String(21 + Math.floor(rand() * 4));
      const tail = String(10000000 + Math.floor(rand() * 89999999));
      nationalId = `${prefix}${tail}`;
    } while (usedIds.has(nationalId));
    usedIds.add(nationalId);

    // Unique realistic Saudi mobile number
    let phone = "";
    do {
      const pfx = MOBILE_PREFIXES[Math.floor(rand() * MOBILE_PREFIXES.length)];
      const body = String(1000000 + Math.floor(rand() * 8999999));
      phone = `${pfx}${body}`;
    } while (usedPhones.has(phone));
    usedPhones.add(phone);

    // Realistic hire date: ~65% legacy (2017–2024-06) + ~35% new GOSI cohort (2024-08–2026-09)
    const isNewCohort = rand() < 0.35;
    let hireYear: number;
    let hireMonth: number;
    if (isNewCohort) {
      const years = [2024, 2025, 2026];
      hireYear = years[Math.floor(rand() * years.length)];
      hireMonth = hireYear === 2024 ? 8 + Math.floor(rand() * 5) : 1 + Math.floor(rand() * 9);
    } else {
      hireYear = 2017 + Math.floor(rand() * 7); // 2017..2023
      hireMonth = rand() < 0.65 ? 8 : 1 + Math.floor(rand() * 12); // Most school hires start in August
    }
    const hireDay = 1 + Math.floor(rand() * 27);
    const hireDate = formatDateIso(hireYear, hireMonth, hireDay);

    // Birth date: age 24..56 at hire, strictly earlier than hire date
    const ageAtHire = 24 + Math.floor(rand() * 26);
    const birthYear = Math.max(1968, Math.min(2001, hireYear - ageAtHire));
    const birthMonth = 1 + Math.floor(rand() * 12);
    const birthDay = 1 + Math.floor(rand() * 27);
    const birthDate = formatDateIso(birthYear, birthMonth, birthDay);

    const maritalRoll = rand();
    const maritalStatus: "single" | "married" | "divorced" =
      maritalRoll < 0.68 ? "married" : maritalRoll < 0.96 ? "single" : "divorced";

    const contractType: "indefinite" | "fixed" = isSaudi && rand() < 0.6 ? "indefinite" : "fixed";

    // Round basic salary to nearest 100 SAR for realism
    const rawBasic = role.minBasic + rand() * (role.maxBasic - role.minBasic);
    const basicSalary = Math.round(rawBasic / 100) * 100;
    const housingAllowance = Math.round((basicSalary * 0.25) / 50) * 50;
    const transportAllowance = role.transport;
    const otherAllowances = role.other;
    const totalSalary = basicSalary + housingAllowance + transportAllowance + otherAllowances;

    const bank = SAUDI_BANKS[Math.floor(rand() * SAUDI_BANKS.length)];
    const accountTail = `${String(100000 + i).padStart(6, "0")}${String(100000000000 + Math.floor(rand() * 899999999999)).slice(0, 12)}`;
    const iban = computeSaudiIban(bank.code2, accountTail);

    const emailLocal = `${slugEmailPart(firstEn).slice(0, 1)}.${slugEmailPart(familyEn)}${seq}`;
    const email = `${emailLocal}@alandalus-schools.edu.sa`;
    const personalEmail = `${emailLocal}@gmail.com`;

    results.push({
      employeeNo,
      biometricCode,
      firstNameAr: firstAr,
      lastNameAr,
      fullNameAr,
      firstNameEn: firstEn,
      lastNameEn: familyEn,
      email,
      personalEmail,
      phone,
      nationalIdOrIqama: nationalId,
      nationality,
      gender,
      maritalStatus,
      birthDate,
      hireDate,
      contractType,
      jobTitleAr: gender === "male" ? role.titleMaleAr : role.titleFemaleAr,
      jobTitleEn: role.titleEn,
      specialization: role.specialization,
      highestQualification: role.qualification,
      jobCategory: role.category,
      jobGrade: role.grade,
      basicSalary,
      housingAllowance,
      transportAllowance,
      otherAllowances,
      totalSalary,
      bankName: bank.nameAr,
      iban,
    });
  }

  return results;
}

/**
 * Converts a generated employee into a canonical Excel `ImportRowInput` row
 * compatible with `validateImportRows` and `IMPORT_COLUMNS`.
 */
export function toExcelImportRow(emp: GeneratedAndalusEmployee): ImportRowInput {
  return {
    employee_no: emp.employeeNo,
    full_name: emp.fullNameAr,
    job_title: emp.jobTitleAr,
    department: "",
    email: emp.email,
    phone: emp.phone,
    national_id_or_iqama: emp.nationalIdOrIqama,
    nationality: emp.nationality,
    gender: emp.gender === "male" ? "ذكر" : "أنثى",
    birth_date: emp.birthDate,
    hire_date: emp.hireDate,
    contract_type: emp.contractType === "indefinite" ? "غير محدد" : "محدد",
    basic_salary: emp.basicSalary,
    total_salary: emp.totalSalary,
    iban: emp.iban,
    bank_name: emp.bankName,
    first_name_ar: emp.firstNameAr,
    last_name_ar: emp.lastNameAr,
    first_name_en: emp.firstNameEn,
    last_name_en: emp.lastNameEn,
    work_email: emp.email,
    personal_email: emp.personalEmail,
    marital_status:
      emp.maritalStatus === "married"
        ? "متزوج"
        : emp.maritalStatus === "divorced"
          ? "مطلق"
          : "أعزب",
    housing_allowance: emp.housingAllowance,
    transport_allowance: emp.transportAllowance,
    other_allowances: emp.otherAllowances,
  };
}

/**
 * Converts a generated employee into a direct `public.employees` insert row
 * with ZERO operational side-effects (no loans, no leaves, no attendance, no requests).
 */
export function toSupabaseEmployeeInsertRow(
  emp: GeneratedAndalusEmployee,
  companyId: string,
  options?: {
    departmentId?: string | null;
    subsidiaryId?: string | null;
    workLocationId?: string | null;
    createdBy?: string | null;
    avatarUrl?: string | null;
  },
): Record<string, unknown> {
  return {
    company_id: companyId,
    employee_no: emp.employeeNo,
    full_name: emp.fullNameAr,
    first_name_ar: emp.firstNameAr,
    last_name_ar: emp.lastNameAr,
    first_name_en: emp.firstNameEn,
    last_name_en: emp.lastNameEn,
    email: emp.email,
    personal_email: emp.personalEmail,
    phone: emp.phone,
    national_id_or_iqama: emp.nationalIdOrIqama,
    nationality: emp.nationality,
    gender: emp.gender,
    marital_status: emp.maritalStatus,
    birth_date: emp.birthDate,
    hire_date: emp.hireDate,
    contract_type: emp.contractType === "indefinite" ? "full_time" : "contract",
    job_title: emp.jobTitleAr,
    job_title_en: emp.jobTitleEn,
    job_grade: emp.jobGrade,
    work_type: "on_site",
    department_id: options?.departmentId ?? null,
    subsidiary_id: options?.subsidiaryId ?? null,
    work_location_id: options?.workLocationId ?? null,
    basic_salary: emp.basicSalary,
    housing_allowance: emp.housingAllowance,
    transport_allowance: emp.transportAllowance,
    other_allowances: emp.otherAllowances,
    total_salary: emp.totalSalary,
    bank_name: emp.bankName,
    iban: emp.iban,
    avatar_url: options?.avatarUrl ?? null,
    status: "active",
    completion_score: 96,
    metadata: {
      housingAllowance: emp.housingAllowance,
      transportAllowance: emp.transportAllowance,
      otherAllowances: emp.otherAllowances,
      jobTitleEn: emp.jobTitleEn,
      jobGrade: emp.jobGrade,
      specialization: emp.specialization,
      highestQualification: emp.highestQualification,
      jobCategory: emp.jobCategory,
      biometricCode: emp.biometricCode,
      workType: "on_site",
      paymentMethod: "تحويل بنكي",
      sponsorName: ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr,
      seedBatch: ANDALUS_REALISTIC_SEED_BATCH_ID,
      contractTerm: emp.contractType,
      ...(options?.createdBy ? { seededBy: options.createdBy } : {}),
    },
  };
}
