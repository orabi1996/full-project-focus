/**
 * Focus HRMS — Built-In Static 2D Motion-Graphics Character Avatars for HR Staff
 *
 * 100% self-hosted local static editorial vector illustrations under `/avatars/`
 * (zero external domains, zero Unsplash, crisp 320x320 static portraits,
 * works in both Live and Demo environments).
 */

export type HrCartoonAvatarCategory = "male" | "female";

export interface HrCartoonAvatarOption {
  id: string;
  labelAr: string;
  labelEn: string;
  roleTagAr: string;
  category: HrCartoonAvatarCategory;
  dataUrl: string;
}

export const HR_CARTOON_AVATARS: readonly HrCartoonAvatarOption[] = [
  // ─── Male Static Motion-Graphics Characters (5) ────────────────────────────
  {
    id: "saudi-exec",
    labelAr: "مدير تنفيذي",
    labelEn: "Saudi Executive",
    roleTagAr: "قيادي",
    category: "male",
    dataUrl: "/avatars/hr-saudi-exec.jpg",
  },
  {
    id: "saudi-hr",
    labelAr: "أخصائي موارد",
    labelEn: "HR Specialist",
    roleTagAr: "موارد بشرية",
    category: "male",
    dataUrl: "/avatars/hr-saudi-hr.jpg",
  },
  {
    id: "corp-manager",
    labelAr: "مدير إداري",
    labelEn: "Corporate Manager",
    roleTagAr: "إدارة ومالية",
    category: "male",
    dataUrl: "/avatars/hr-corp-manager.jpg",
  },
  {
    id: "teacher-male",
    labelAr: "معلم / أكاديمي",
    labelEn: "Educator",
    roleTagAr: "تعليمي",
    category: "male",
    dataUrl: "/avatars/hr-teacher-male.jpg",
  },
  {
    id: "ops-specialist",
    labelAr: "أخصائي عمليات",
    labelEn: "Operations & Tech",
    roleTagAr: "عمليات وتقنية",
    category: "male",
    dataUrl: "/avatars/hr-ops-specialist.jpg",
  },

  // ─── Female Static Motion-Graphics Characters (5) ──────────────────────────
  {
    id: "exec-female",
    labelAr: "مديرة تنفيذية",
    labelEn: "Executive Director",
    roleTagAr: "قيادية",
    category: "female",
    dataUrl: "/avatars/hr-exec-female.jpg",
  },
  {
    id: "hr-female",
    labelAr: "أخصائية موارد",
    labelEn: "HR Specialist (F)",
    roleTagAr: "موارد بشرية",
    category: "female",
    dataUrl: "/avatars/hr-hr-female.jpg",
  },
  {
    id: "teacher-female",
    labelAr: "معلمة / مشرفة",
    labelEn: "Educator (F)",
    roleTagAr: "تعليمية",
    category: "female",
    dataUrl: "/avatars/hr-teacher-female.jpg",
  },
  {
    id: "finance-female",
    labelAr: "محاسبة ومالية",
    labelEn: "Finance Analyst",
    roleTagAr: "مالية",
    category: "female",
    dataUrl: "/avatars/hr-finance-female.jpg",
  },
  {
    id: "tech-female",
    labelAr: "أخصائية تقنية",
    labelEn: "Tech Specialist (F)",
    roleTagAr: "تقنية",
    category: "female",
    dataUrl: "/avatars/hr-tech-female.jpg",
  },
];

/**
 * Deterministically picks a clean local static motion-graphics HR avatar
 * when an employee has no custom uploaded photo yet (zero external Unsplash requests).
 */
export function getDefaultHrCartoonAvatar(
  gender?: string | null,
  seed?: string | null,
): string {
  const normalizedGender = String(gender || "").trim().toLowerCase();
  const isFemale =
    normalizedGender === "female" ||
    normalizedGender === "f" ||
    normalizedGender === "أنثى" ||
    normalizedGender === "انثى";

  const pool = isFemale
    ? HR_CARTOON_AVATARS.filter((a) => a.category === "female")
    : HR_CARTOON_AVATARS.filter((a) => a.category === "male");

  if (!seed) return pool[0].dataUrl;

  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length].dataUrl;
}
