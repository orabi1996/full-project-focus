import type { Employee } from "../../types";
import { isValidIbanMod97 } from "../utils/export-helpers";
import { isSaudiNationality } from "./employees/completion";

// ============================================================================
// Sprint 8: Employee 360° Profile Health, Completeness & Compliance Analyzer
// Pure, deterministic domain module — zero UI or side-effect dependencies.
// ============================================================================

export interface EmployeeCompensationBreakdown {
  basic: number;
  housing: number;
  transport: number;
  other: number;
  total: number;
  basicPct: number;
  housingPct: number;
  transportPct: number;
  otherPct: number;
  gosiContributoryWage: number;
  gosiEmployeeMonthly: number;
  gosiEmployerMonthly: number;
  estimatedNetMonthly: number;
}

const KSA_GOSI_MAX_CONTRIBUTORY_WAGE = 45_000;
const KSA_GOSI_SAUDI_EMPLOYEE_RATE = 0.0975;
const KSA_GOSI_SAUDI_EMPLOYER_RATE = 0.1175;
const KSA_GOSI_NON_SAUDI_EMPLOYER_RATE = 0.02;

function sanitizePositiveAmount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

/**
 * Pure compensation & KSA 2026 GOSI calculator for the 360° executive overview.
 * Contributory wage = min(45,000, basic + housing).
 */
export function computeEmployeeCompensationBreakdown(
  employee: Partial<Employee>,
): EmployeeCompensationBreakdown {
  const basic = sanitizePositiveAmount(employee.basicSalary);
  const housing = sanitizePositiveAmount(employee.housingAllowance);
  const transport = sanitizePositiveAmount(employee.transportAllowance);

  const customAllowancesSum = Array.isArray(employee.customAllowances)
    ? employee.customAllowances.reduce(
        (sum, item) => sum + sanitizePositiveAmount(item?.amount),
        0,
      )
    : 0;

  const hasExplicitOther =
    typeof employee.otherAllowances === "number" && Number.isFinite(employee.otherAllowances);
  const other = hasExplicitOther
    ? sanitizePositiveAmount(employee.otherAllowances)
    : customAllowancesSum;

  const componentSum = basic + housing + transport + other;
  const fallbackTotal = sanitizePositiveAmount(employee.totalSalary);
  const total = componentSum > 0 ? componentSum : fallbackTotal;

  const basicPct = total > 0 ? Math.round((basic / total) * 100) : 0;
  const housingPct = total > 0 ? Math.round((housing / total) * 100) : 0;
  const transportPct = total > 0 ? Math.round((transport / total) * 100) : 0;
  const otherPct = total > 0 ? Math.round((other / total) * 100) : 0;

  const gosiContributoryWage = Math.min(KSA_GOSI_MAX_CONTRIBUTORY_WAGE, basic + housing);
  const isSaudi = isSaudiNationality(employee.nationality);

  const storedEmployeeGosi = sanitizePositiveAmount(employee.gosiEmployeeDeduction);
  const gosiEmployeeMonthly =
    storedEmployeeGosi > 0
      ? Math.round(storedEmployeeGosi)
      : isSaudi
        ? Math.round(gosiContributoryWage * KSA_GOSI_SAUDI_EMPLOYEE_RATE)
        : 0;

  const gosiEmployerMonthly = isSaudi
    ? Math.round(gosiContributoryWage * KSA_GOSI_SAUDI_EMPLOYER_RATE)
    : Math.round(gosiContributoryWage * KSA_GOSI_NON_SAUDI_EMPLOYER_RATE);

  const estimatedNetMonthly = Math.max(0, Math.round(total - gosiEmployeeMonthly));

  return {
    basic,
    housing,
    transport,
    other,
    total,
    basicPct,
    housingPct,
    transportPct,
    otherPct,
    gosiContributoryWage,
    gosiEmployeeMonthly,
    gosiEmployerMonthly,
    estimatedNetMonthly,
  };
}

export type EmployeeProfileTabKey =
  | "overview"
  | "identity"
  | "job"
  | "compensation"
  | "education"
  | "assets"
  | "documents"
  | "activity";

export type EmployeeProfileTargetTabKey = Exclude<EmployeeProfileTabKey, "overview">;

export type ProfileAlertSeverity = "critical" | "warning" | "ok";

export interface ProfileComplianceAlert {
  id: string;
  titleAr: string;
  detailAr: string;
  severity: ProfileAlertSeverity;
  targetTab: EmployeeProfileTargetTabKey;
  daysRemaining?: number | null;
}

export interface ProfileMissingField {
  key: string;
  labelAr: string;
  targetTab: EmployeeProfileTargetTabKey;
}

export interface EmployeeProfileHealthReport {
  score: number;
  completedChecks: number;
  totalChecks: number;
  missingFields: ProfileMissingField[];
  missingByTab: Partial<Record<EmployeeProfileTargetTabKey, number>>;
  alerts: ProfileComplianceAlert[];
  criticalAlertsCount: number;
  warningAlertsCount: number;
  tenureLabelAr: string;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function isNonEmptyString(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

function parseIsoDate(dateStr: unknown): Date | null {
  if (!isNonEmptyString(dateStr)) return null;
  const trimmed = dateStr.trim();
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function computeDaysUntil(targetDate: Date, now: Date): number {
  const startOfNow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const startOfTarget = Date.UTC(
    targetDate.getUTCFullYear(),
    targetDate.getUTCMonth(),
    targetDate.getUTCDate(),
  );
  return Math.round((startOfTarget - startOfNow) / MS_PER_DAY);
}

/**
 * Computes human-friendly Arabic tenure label from hire date (e.g., "3 سنوات و4 أشهر").
 */
export function formatArabicTenure(
  hireDateStr: unknown,
  now: Date = new Date(),
  fallbackYears?: number,
): string {
  const hireDate = parseIsoDate(hireDateStr);
  if (!hireDate) {
    if (typeof fallbackYears === "number" && Number.isFinite(fallbackYears) && fallbackYears > 0) {
      return fallbackYears === 1
        ? "سنة واحدة"
        : fallbackYears === 2
          ? "سنتان"
          : `${fallbackYears} سنوات`;
    }
    return "غير محدد";
  }

  let totalMonths =
    (now.getUTCFullYear() - hireDate.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - hireDate.getUTCMonth());
  if (now.getUTCDate() < hireDate.getUTCDate()) {
    totalMonths -= 1;
  }

  if (totalMonths < 1) {
    return "أقل من شهر";
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  const yearPart =
    years === 0
      ? ""
      : years === 1
        ? "سنة"
        : years === 2
          ? "سنتان"
          : years <= 10
            ? `${years} سنوات`
            : `${years} سنة`;

  const monthPart =
    months === 0
      ? ""
      : months === 1
        ? "شهر"
        : months === 2
          ? "شهران"
          : months <= 10
            ? `${months} أشهر`
            : `${months} شهراً`;

  if (yearPart && monthPart) return `${yearPart} و${monthPart}`;
  return yearPart || monthPart || "أقل من شهر";
}

/**
 * Evaluates live 360° profile completeness, expiry & regulatory alerts, and tenure
 * across HR, Payroll/WPS, Qiwa, and Biometric requirements.
 */
export function evaluateEmployeeProfileHealth(
  employee: Partial<Employee>,
  now: Date = new Date(),
): EmployeeProfileHealthReport {
  const missingFields: ProfileMissingField[] = [];

  const checks: Array<{
    key: string;
    labelAr: string;
    targetTab: EmployeeProfileTargetTabKey;
    passed: boolean;
  }> = [
    {
      key: "fullNameAr",
      labelAr: "الاسم الكامل بالعربية",
      targetTab: "identity",
      passed: isNonEmptyString(employee.firstNameAr) && isNonEmptyString(employee.lastNameAr),
    },
    {
      key: "fullNameEn",
      labelAr: "الاسم الكامل بالإنجليزية",
      targetTab: "identity",
      passed: isNonEmptyString(employee.firstNameEn) && isNonEmptyString(employee.lastNameEn),
    },
    {
      key: "nationalIdOrIqama",
      labelAr: "رقم الهوية الوطنية أو الإقامة",
      targetTab: "identity",
      passed: isNonEmptyString(employee.nationalIdOrIqama),
    },
    {
      key: "nationalIdExpiry",
      labelAr: "تاريخ انتهاء الهوية / الإقامة",
      targetTab: "identity",
      passed: parseIsoDate(employee.nationalIdExpiry) !== null,
    },
    {
      key: "email",
      labelAr: "البريد الإلكتروني الوظيفي",
      targetTab: "identity",
      passed: isNonEmptyString(employee.email) && employee.email.includes("@"),
    },
    {
      key: "phone",
      labelAr: "رقم الجوال الأساسي",
      targetTab: "identity",
      passed: isNonEmptyString(employee.phone),
    },
    {
      key: "nationalAddress",
      labelAr: "العنوان الوطني أو عنوان السكن",
      targetTab: "identity",
      passed:
        isNonEmptyString(employee.shortNationalAddress) ||
        isNonEmptyString(employee.currentResidenceAddress),
    },
    {
      key: "jobAndDepartment",
      labelAr: "المسمى الوظيفي والقسم",
      targetTab: "job",
      passed:
        isNonEmptyString(employee.jobTitleAr) &&
        (isNonEmptyString(employee.departmentId) || isNonEmptyString(employee.departmentName)),
    },
    {
      key: "hireDate",
      labelAr: "تاريخ المباشرة / التعيين",
      targetTab: "job",
      passed:
        parseIsoDate(employee.hireDate) !== null || parseIsoDate(employee.joiningDate) !== null,
    },
    {
      key: "qiwaContractNo",
      labelAr: "رقم عقد قوى الموثق",
      targetTab: "job",
      passed: isNonEmptyString(employee.qiwaContractNo),
    },
    {
      key: "basicSalary",
      labelAr: "الراتب الأساسي",
      targetTab: "compensation",
      passed:
        typeof employee.basicSalary === "number" &&
        Number.isFinite(employee.basicSalary) &&
        employee.basicSalary > 0,
    },
    {
      key: "iban",
      labelAr: "رقم الآيبان البنكي الصحيح (IBAN Mod-97)",
      targetTab: "compensation",
      passed:
        employee.paymentMethod === "cash" ||
        (isNonEmptyString(employee.iban) && isValidIbanMod97(employee.iban)),
    },
  ];

  const missingByTab: Partial<Record<EmployeeProfileTargetTabKey, number>> = {};
  let completedChecks = 0;

  for (const check of checks) {
    if (check.passed) {
      completedChecks += 1;
    } else {
      missingFields.push({
        key: check.key,
        labelAr: check.labelAr,
        targetTab: check.targetTab,
      });
      missingByTab[check.targetTab] = (missingByTab[check.targetTab] ?? 0) + 1;
    }
  }

  const totalChecks = checks.length;
  const score = totalChecks > 0 ? Math.round((completedChecks / totalChecks) * 100) : 0;

  // ==========================================================================
  // 6 Structured Compliance & Expiry Alerts
  // ==========================================================================
  const alerts: ProfileComplianceAlert[] = [];

  // 1. National ID / Iqama Expiry
  const idExpiryDate = parseIsoDate(employee.nationalIdExpiry);
  if (!isNonEmptyString(employee.nationalIdOrIqama)) {
    alerts.push({
      id: "national_id_expiry",
      titleAr: "الهوية الوطنية / الإقامة",
      detailAr: "رقم الهوية أو الإقامة غير مسجل في ملف الموظف.",
      severity: "critical",
      targetTab: "identity",
      daysRemaining: null,
    });
  } else if (!idExpiryDate) {
    alerts.push({
      id: "national_id_expiry",
      titleAr: "الهوية الوطنية / الإقامة",
      detailAr: "تاريخ انتهاء الهوية أو الإقامة غير مسجل للمتابعة الآلية.",
      severity: "warning",
      targetTab: "identity",
      daysRemaining: null,
    });
  } else {
    const daysLeft = computeDaysUntil(idExpiryDate, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "national_id_expiry",
        titleAr: "الهوية الوطنية / الإقامة",
        detailAr: `منتهية الصلاحية منذ ${Math.abs(daysLeft)} يوماً — يتطلب التجديد الفوري.`,
        severity: "critical",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    } else if (daysLeft <= 60) {
      alerts.push({
        id: "national_id_expiry",
        titleAr: "الهوية الوطنية / الإقامة",
        detailAr: `تنتهي خلال ${daysLeft} يوماً — يوصى ببدء إجراءات التجديد.`,
        severity: "warning",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    } else {
      alerts.push({
        id: "national_id_expiry",
        titleAr: "الهوية الوطنية / الإقامة",
        detailAr: `سارية المفعول (متبقي ${daysLeft} يوماً).`,
        severity: "ok",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    }
  }

  // 2. Passport Expiry
  const passportExpiryDate = parseIsoDate(employee.passportExpiry);
  if (!isNonEmptyString(employee.passportNo)) {
    alerts.push({
      id: "passport_expiry",
      titleAr: "جواز السفر",
      detailAr: "رقم جواز السفر غير مسجل (مطلوب لإجراءات مقيم والسفر).",
      severity: "warning",
      targetTab: "identity",
      daysRemaining: null,
    });
  } else if (!passportExpiryDate) {
    alerts.push({
      id: "passport_expiry",
      titleAr: "جواز السفر",
      detailAr: "تاريخ انتهاء جواز السفر غير مسجل.",
      severity: "warning",
      targetTab: "identity",
      daysRemaining: null,
    });
  } else {
    const daysLeft = computeDaysUntil(passportExpiryDate, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "passport_expiry",
        titleAr: "جواز السفر",
        detailAr: `جواز السفر منتهي منذ ${Math.abs(daysLeft)} يوماً.`,
        severity: "critical",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    } else if (daysLeft <= 90) {
      alerts.push({
        id: "passport_expiry",
        titleAr: "جواز السفر",
        detailAr: `ينتهي جواز السفر خلال ${daysLeft} يوماً.`,
        severity: "warning",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    } else {
      alerts.push({
        id: "passport_expiry",
        titleAr: "جواز السفر",
        detailAr: `ساري المفعول (متبقي ${daysLeft} يوماً).`,
        severity: "ok",
        targetTab: "identity",
        daysRemaining: daysLeft,
      });
    }
  }

  // 3. Employment Contract & Qiwa
  const contractEndDate = parseIsoDate(employee.contractEndDate);
  const hasQiwa = isNonEmptyString(employee.qiwaContractNo);
  if (contractEndDate) {
    const daysLeft = computeDaysUntil(contractEndDate, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "contract_qiwa",
        titleAr: "عقد العمل وتوثيق قوى",
        detailAr: `انتهى العقد منذ ${Math.abs(daysLeft)} يوماً — يرجى التجديد والتوثيق في قوى.`,
        severity: "critical",
        targetTab: "job",
        daysRemaining: daysLeft,
      });
    } else if (daysLeft <= 60) {
      alerts.push({
        id: "contract_qiwa",
        titleAr: "عقد العمل وتوثيق قوى",
        detailAr: hasQiwa
          ? `ينتهي عقد قوى (${employee.qiwaContractNo}) خلال ${daysLeft} يوماً.`
          : `ينتهي العقد خلال ${daysLeft} يوماً ولم يُسجل رقم توثيق قوى بعد.`,
        severity: "warning",
        targetTab: "job",
        daysRemaining: daysLeft,
      });
    } else if (!hasQiwa) {
      alerts.push({
        id: "contract_qiwa",
        titleAr: "عقد العمل وتوثيق قوى",
        detailAr: "العقد سارٍ ولكن رقم عقد قوى الرقمي غير مسجل للامتثال.",
        severity: "warning",
        targetTab: "job",
        daysRemaining: daysLeft,
      });
    } else {
      alerts.push({
        id: "contract_qiwa",
        titleAr: "عقد العمل وتوثيق قوى",
        detailAr: `موثق في قوى (${employee.qiwaContractNo}) — متبقي ${daysLeft} يوماً.`,
        severity: "ok",
        targetTab: "job",
        daysRemaining: daysLeft,
      });
    }
  } else if (!hasQiwa) {
    alerts.push({
      id: "contract_qiwa",
      titleAr: "عقد العمل وتوثيق قوى",
      detailAr: "رقم عقد قوى الموثق غير مسجل بعد (إلزامي لنظام العمل السعودي).",
      severity: "warning",
      targetTab: "job",
      daysRemaining: null,
    });
  } else {
    alerts.push({
      id: "contract_qiwa",
      titleAr: "عقد العمل وتوثيق قوى",
      detailAr: `موثق في قوى برقم (${employee.qiwaContractNo}).`,
      severity: "ok",
      targetTab: "job",
      daysRemaining: null,
    });
  }

  // 4. IBAN Mod-97 / WPS Bank Readiness
  const isCashPayment = employee.paymentMethod === "cash";
  if (isCashPayment) {
    alerts.push({
      id: "iban_wps",
      titleAr: "الحساب البنكي وحماية الأجور (WPS)",
      detailAr: "طريقة الصرف نقدية (يُوصى بالتحويل البنكي للامتثال لمُدد وحماية الأجور).",
      severity: "warning",
      targetTab: "compensation",
      daysRemaining: null,
    });
  } else if (!isNonEmptyString(employee.iban)) {
    alerts.push({
      id: "iban_wps",
      titleAr: "الحساب البنكي وحماية الأجور (WPS)",
      detailAr: "رقم الآيبان البنكي (IBAN) مفقود — سيتعذر إدراج الموظف في ملف WPS البنكي.",
      severity: "critical",
      targetTab: "compensation",
      daysRemaining: null,
    });
  } else if (!isValidIbanMod97(employee.iban)) {
    alerts.push({
      id: "iban_wps",
      titleAr: "الحساب البنكي وحماية الأجور (WPS)",
      detailAr: "صيغة رقم الآيبان غير صالحة وفق فحص Mod-97 — يرجى التصحيح قبل مسيّر الرواتب.",
      severity: "critical",
      targetTab: "compensation",
      daysRemaining: null,
    });
  } else {
    alerts.push({
      id: "iban_wps",
      titleAr: "الحساب البنكي وحماية الأجور (WPS)",
      detailAr: "رقم الآيبان معتمد وصالح للتحويل البنكي المباشر (Mod-97 Verified).",
      severity: "ok",
      targetTab: "compensation",
      daysRemaining: null,
    });
  }

  // 5. Biometric Terminal Link
  if (!isNonEmptyString(employee.biometricId)) {
    alerts.push({
      id: "biometric_link",
      titleAr: "ربط جهاز البصمة والحضور",
      detailAr: "رقم البصمة غير مربوط بعد — قد لا تُلتقط سجلات الحضور الآلي للموظف.",
      severity: "warning",
      targetTab: "identity",
      daysRemaining: null,
    });
  } else {
    alerts.push({
      id: "biometric_link",
      titleAr: "ربط جهاز البصمة والحضور",
      detailAr: `مربوط بنجاح برقم البصمة (${employee.biometricId}).`,
      severity: "ok",
      targetTab: "identity",
      daysRemaining: null,
    });
  }

  // 6. Probation Status Countdown (KSA 2026 up to 180 days)
  if (employee.status === "probation") {
    const startRef =
      parseIsoDate(employee.joiningDate) || parseIsoDate(employee.hireDate);
    const probationDays =
      typeof employee.probationDays === "number" && employee.probationDays > 0
        ? employee.probationDays
        : 90;
    const explicitEnd = parseIsoDate(employee.probationEndDate);
    const computedEnd =
      explicitEnd ||
      (startRef ? new Date(startRef.getTime() + probationDays * MS_PER_DAY) : null);

    if (computedEnd) {
      const daysLeft = computeDaysUntil(computedEnd, now);
      if (daysLeft < 0) {
        alerts.push({
          id: "probation_status",
          titleAr: "فترة التجربة والتثبيت",
          detailAr: `تجاوز الموظف نهاية فترة التجربة بـ ${Math.abs(daysLeft)} يوماً — يلزم قرار التثبيت.`,
          severity: "critical",
          targetTab: "job",
          daysRemaining: daysLeft,
        });
      } else if (daysLeft <= 15) {
        alerts.push({
          id: "probation_status",
          titleAr: "فترة التجربة والتثبيت",
          detailAr: `متبقي ${daysLeft} يوماً على نهاية فترة التجربة (${probationDays} يوماً).`,
          severity: "warning",
          targetTab: "job",
          daysRemaining: daysLeft,
        });
      } else {
        alerts.push({
          id: "probation_status",
          titleAr: "فترة التجربة والتثبيت",
          detailAr: `ضمن فترة التجربة (${probationDays} يوماً) — متبقي ${daysLeft} يوماً.`,
          severity: "ok",
          targetTab: "job",
          daysRemaining: daysLeft,
        });
      }
    } else {
      alerts.push({
        id: "probation_status",
        titleAr: "فترة التجربة والتثبيت",
        detailAr: `الموظف في فترة التجربة (${probationDays} يوماً) — يرجى توثيق تاريخ المباشرة.`,
        severity: "warning",
        targetTab: "job",
        daysRemaining: null,
      });
    }
  } else {
    alerts.push({
      id: "probation_status",
      titleAr: "حالة التثبيت الوظيفي",
      detailAr:
        employee.status === "active"
          ? "موظف مثبت ونشط على رأس العمل."
          : employee.status === "on_leave"
            ? "في إجازة رسمية حالياً."
            : "الحالة الوظيفية مسجلة ومحدثة في النظام.",
      severity: "ok",
      targetTab: "job",
      daysRemaining: null,
    });
  }

  const criticalAlertsCount = alerts.filter((a) => a.severity === "critical").length;
  const warningAlertsCount = alerts.filter((a) => a.severity === "warning").length;

  const tenureLabelAr = formatArabicTenure(
    employee.hireDate || employee.joiningDate,
    now,
    employee.yearsOfService,
  );

  return {
    score,
    completedChecks,
    totalChecks,
    missingFields,
    missingByTab,
    alerts,
    criticalAlertsCount,
    warningAlertsCount,
    tenureLabelAr,
  };
}
