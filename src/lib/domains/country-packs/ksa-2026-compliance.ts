// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 5: KSA 2026 STATUTORY COMPLIANCE ENGINE
// SSOC Sector Quotas & MHRSD Tiered Violation Risk Evaluator (Classes A/B/C)
// src/lib/domains/country-packs/ksa-2026-compliance.ts
// ============================================================================

import { roundHalfUp, sanitizeNonNegativeNumber } from "./numeric-guards";

export type EstablishmentClass = "A" | "B" | "C";

export type SsocSectorKey =
  | "engineering"
  | "sales_marketing"
  | "procurement"
  | "finance_accounting"
  | "admin_support";

export interface SsocSectorQuotaRule {
  sectorKey: SsocSectorKey;
  sectorNameAr: string;
  sectorNameEn: string;
  requiredPct: number;
  effectiveFrom: string;
  legalReference: string;
  keywords: readonly string[];
}

export const SSOC_2026_SECTOR_QUOTAS: Record<SsocSectorKey, SsocSectorQuotaRule> = {
  engineering: {
    sectorKey: "engineering",
    sectorNameAr: "المهن الهندسية",
    sectorNameEn: "Engineering Professions",
    requiredPct: 30,
    effectiveFrom: "2026-01-01",
    legalReference: "قرار وزارة الموارد البشرية بتوطين المهن الهندسية بنسبة 30% (تصنيف SSOC 2026)",
    keywords: [
      "engineering",
      "engineer",
      "architect",
      "civil",
      "mechanical",
      "electrical",
      "هندسة",
      "مهندس",
      "هندسي",
      "هندسية",
      "معماري",
    ],
  },
  sales_marketing: {
    sectorKey: "sales_marketing",
    sectorNameAr: "المبيعات والتسويق",
    sectorNameEn: "Sales & Marketing",
    requiredPct: 60,
    effectiveFrom: "2026-01-01",
    legalReference: "قرار وزارة الموارد البشرية بتوطين مهن المبيعات والتسويق بنسبة 60% (تصنيف SSOC 2026)",
    keywords: [
      "sales",
      "marketing",
      "commercial",
      "account executive",
      "business development",
      "مبيعات",
      "تسويق",
      "مبيعات وتسويق",
      "تجاري",
      "تطوير أعمال",
    ],
  },
  procurement: {
    sectorKey: "procurement",
    sectorNameAr: "المشتريات وسلاسل الإمداد",
    sectorNameEn: "Procurement & Supply Chain",
    requiredPct: 70,
    effectiveFrom: "2026-01-01",
    legalReference: "قرار وزارة الموارد البشرية بتوطين مهن المشتريات بنسبة 70% (تصنيف SSOC 2026)",
    keywords: [
      "procurement",
      "purchasing",
      "buyer",
      "supply chain",
      "sourcing",
      "مشتريات",
      "مشتري",
      "توريد",
      "سلاسل الإمداد",
    ],
  },
  finance_accounting: {
    sectorKey: "finance_accounting",
    sectorNameAr: "المالية والمحاسبة",
    sectorNameEn: "Finance & Accounting",
    requiredPct: 50,
    effectiveFrom: "2026-01-01",
    legalReference: "قرار وزارة الموارد البشرية بتوطين مهن المحاسبة والمالية بنسبة 50% (تصنيف SSOC 2026)",
    keywords: [
      "finance",
      "accounting",
      "accountant",
      "financial",
      "auditor",
      "audit",
      "treasury",
      "مالية",
      "محاسبة",
      "محاسب",
      "مالي",
      "تدقيق",
      "مراجعة مالية",
    ],
  },
  admin_support: {
    sectorKey: "admin_support",
    sectorNameAr: "الإدارة والدعم الإداري والموارد البشرية",
    sectorNameEn: "Administration & Support",
    requiredPct: 100,
    effectiveFrom: "2026-01-01",
    legalReference: "قرار وزارة الموارد البشرية بقصر المهن الإدارية المساندة على السعوديين بنسبة 100% (SSOC 2026)",
    keywords: [
      "admin",
      "administration",
      "administrative",
      "support",
      "reception",
      "secretary",
      "human resources",
      "hr",
      "government relations",
      "إدارة",
      "إداري",
      "إدارية",
      "الدعم الإداري",
      "سكرتارية",
      "استقبال",
      "موارد بشرية",
      "الموارد البشرية",
      "شؤون الموظفين",
      "تعقيب",
    ],
  },
};

export interface KsaComplianceEmployeeInput {
  id?: string;
  isSaudi?: boolean;
  nationality?: string | null;
  sectorKey?: SsocSectorKey | string | null;
  ssocSector?: SsocSectorKey | string | null;
  department?: string | null;
  departmentName?: string | null;
  jobTitle?: string | null;
  position?: string | null;
  basicSalary?: number | null;
  housingAllowance?: number | null;
  gosiWage?: number | null;
  monthlyWage?: number | null;
  totalSalary?: number | null;
  iban?: string | null;
  nationalId?: string | null;
  iqamaNumber?: string | null;
  qiwaContractAuthenticated?: boolean | null;
  hasQiwaContract?: boolean | null;
  wpsEnrolled?: boolean | null;
  gosiRegistered?: boolean | null;
  probationDays?: number | null;
  hasWrittenProbationExtension?: boolean | null;
  status?: string | null;
}

export interface SsocSectorQuotaEvaluation {
  sectorKey: SsocSectorKey;
  sectorNameAr: string;
  requiredPct: number;
  totalInSector: number;
  saudiInSector: number;
  actualPct: number;
  gapCount: number;
  compliant: boolean;
}

export type MhrsdViolationSeverity = "critical" | "high" | "medium";

export interface MhrsdViolationRiskItem {
  code: string;
  titleAr: string;
  severity: MhrsdViolationSeverity;
  affectedCount: number;
  finePerViolationSar: number;
  estimatedTotalExposureSar: number;
  remediationAr: string;
}

export interface EvaluateMhrsdViolationRisksInput {
  employees: readonly KsaComplianceEmployeeInput[];
  expiringOrExpiredDocsCount?: number;
  article93BreachCount?: number;
  establishmentClass?: EstablishmentClass;
}

export interface MhrsdViolationRiskEvaluation {
  establishmentClass: EstablishmentClass;
  totalViolationsCount: number;
  totalEstimatedExposureSar: number;
  complianceScorePct: number;
  risks: MhrsdViolationRiskItem[];
}

const SAUDI_NATIONALITY_MARKERS = new Set([
  "sa",
  "ksa",
  "saudi",
  "saudi arabia",
  "سعودي",
  "سعودية",
  "المملكة العربية السعودية",
]);

const SECTOR_ORDER: readonly SsocSectorKey[] = [
  "engineering",
  "sales_marketing",
  "procurement",
  "finance_accounting",
  "admin_support",
];

const SEVERITY_RANK: Record<MhrsdViolationSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
};

const MHRSD_FINES_BY_CLASS: Record<
  "expired_docs" | "article_93" | "ssoc_quota" | "wps_iban" | "qiwa_contract" | "gosi_unregistered" | "nitaqat_wage" | "probation_cap",
  Record<EstablishmentClass, number>
> = {
  expired_docs: { A: 10000, B: 5000, C: 2500 },
  article_93: { A: 5000, B: 2500, C: 1000 },
  ssoc_quota: { A: 8000, B: 4000, C: 2000 },
  wps_iban: { A: 5000, B: 3000, C: 1500 },
  qiwa_contract: { A: 4000, B: 2000, C: 1000 },
  gosi_unregistered: { A: 10000, B: 5000, C: 2000 },
  nitaqat_wage: { A: 2000, B: 1000, C: 500 },
  probation_cap: { A: 3000, B: 1500, C: 1000 },
};

/**
 * Classifies an establishment under MHRSD penalty tier rules:
 * - Class A: >= 50 employees
 * - Class B: 21..49 employees
 * - Class C: <= 20 employees
 */
export function resolveEstablishmentClass(employeeCount: number): EstablishmentClass {
  const safeCount = Math.floor(sanitizeNonNegativeNumber(employeeCount));
  if (safeCount >= 50) return "A";
  if (safeCount >= 21) return "B";
  return "C";
}

function resolveEmployeeIsSaudi(employee: KsaComplianceEmployeeInput): boolean {
  if (typeof employee.isSaudi === "boolean") {
    return employee.isSaudi;
  }
  if (typeof employee.nationality === "string") {
    const normalized = employee.nationality.trim().toLowerCase();
    if (SAUDI_NATIONALITY_MARKERS.has(normalized)) {
      return true;
    }
    if (normalized.length > 0) {
      return false;
    }
  }
  if (typeof employee.nationalId === "string") {
    const trimmed = employee.nationalId.trim();
    if (/^1\d{9}$/.test(trimmed)) return true;
    if (/^2\d{9}$/.test(trimmed)) return false;
  }
  return false;
}

function resolveEmployeeSsocSector(employee: KsaComplianceEmployeeInput): SsocSectorKey | null {
  const explicitRaw = (employee.sectorKey ?? employee.ssocSector ?? "").trim().toLowerCase();
  if (explicitRaw && Object.prototype.hasOwnProperty.call(SSOC_2026_SECTOR_QUOTAS, explicitRaw)) {
    return explicitRaw as SsocSectorKey;
  }

  const haystack = [
    employee.sectorKey,
    employee.ssocSector,
    employee.jobTitle,
    employee.position,
    employee.department,
    employee.departmentName,
  ]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ")
    .toLowerCase();

  if (!haystack) return null;

  for (const key of SECTOR_ORDER) {
    const rule = SSOC_2026_SECTOR_QUOTAS[key];
    if (rule.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return key;
    }
  }

  return null;
}

function resolveEmployeeWageForCompliance(employee: KsaComplianceEmployeeInput): number | null {
  if (typeof employee.gosiWage === "number" && Number.isFinite(employee.gosiWage)) {
    return sanitizeNonNegativeNumber(employee.gosiWage);
  }
  if (typeof employee.monthlyWage === "number" && Number.isFinite(employee.monthlyWage)) {
    return sanitizeNonNegativeNumber(employee.monthlyWage);
  }
  if (typeof employee.basicSalary === "number" && Number.isFinite(employee.basicSalary)) {
    const housing =
      typeof employee.housingAllowance === "number" && Number.isFinite(employee.housingAllowance)
        ? sanitizeNonNegativeNumber(employee.housingAllowance)
        : 0;
    return roundHalfUp(sanitizeNonNegativeNumber(employee.basicSalary) + housing, 2);
  }
  if (typeof employee.totalSalary === "number" && Number.isFinite(employee.totalSalary)) {
    return sanitizeNonNegativeNumber(employee.totalSalary);
  }
  return null;
}

/**
 * Evaluates 2026 SSOC localized profession quotas across the 5 regulated sectors.
 */
export function evaluateSsocSectorQuotas(
  employees: readonly KsaComplianceEmployeeInput[],
): SsocSectorQuotaEvaluation[] {
  const safeEmployees = Array.isArray(employees) ? employees : [];
  const counts: Record<SsocSectorKey, { total: number; saudi: number }> = {
    engineering: { total: 0, saudi: 0 },
    sales_marketing: { total: 0, saudi: 0 },
    procurement: { total: 0, saudi: 0 },
    finance_accounting: { total: 0, saudi: 0 },
    admin_support: { total: 0, saudi: 0 },
  };

  for (const emp of safeEmployees) {
    const sector = resolveEmployeeSsocSector(emp);
    if (!sector) continue;
    counts[sector].total += 1;
    if (resolveEmployeeIsSaudi(emp)) {
      counts[sector].saudi += 1;
    }
  }

  return SECTOR_ORDER.map((sectorKey) => {
    const rule = SSOC_2026_SECTOR_QUOTAS[sectorKey];
    const { total: totalInSector, saudi: saudiInSector } = counts[sectorKey];
    const actualPct = totalInSector > 0 ? roundHalfUp((saudiInSector / totalInSector) * 100, 2) : 0;
    const requiredSaudiCount =
      totalInSector > 0 ? Math.ceil((totalInSector * rule.requiredPct) / 100) : 0;
    const gapCount = Math.max(0, requiredSaudiCount - saudiInSector);
    const compliant = totalInSector === 0 ? true : actualPct >= rule.requiredPct;

    return {
      sectorKey,
      sectorNameAr: rule.sectorNameAr,
      requiredPct: rule.requiredPct,
      totalInSector,
      saudiInSector,
      actualPct,
      gapCount,
      compliant,
    };
  });
}

/**
 * Evaluates MHRSD 2026 violation risks and tiered financial exposure (SAR)
 * based on Establishment Class (A >= 50, B 21-49, C <= 20).
 */
export function evaluateMhrsdViolationRisks(
  input: EvaluateMhrsdViolationRisksInput,
): MhrsdViolationRiskEvaluation {
  const safeEmployees = Array.isArray(input.employees) ? input.employees : [];
  const establishmentClass: EstablishmentClass =
    input.establishmentClass ?? resolveEstablishmentClass(safeEmployees.length);
  const expiringOrExpiredDocsCount = Math.floor(
    sanitizeNonNegativeNumber(input.expiringOrExpiredDocsCount ?? 0),
  );
  const article93BreachCount = Math.floor(
    sanitizeNonNegativeNumber(input.article93BreachCount ?? 0),
  );

  const risks: MhrsdViolationRiskItem[] = [];

  const pushRisk = (params: {
    code: string;
    titleAr: string;
    severity: MhrsdViolationSeverity;
    affectedCount: number;
    finePerViolationSar: number;
    remediationAr: string;
  }) => {
    if (params.affectedCount <= 0) return;
    risks.push({
      code: params.code,
      titleAr: params.titleAr,
      severity: params.severity,
      affectedCount: params.affectedCount,
      finePerViolationSar: params.finePerViolationSar,
      estimatedTotalExposureSar: roundHalfUp(
        params.affectedCount * params.finePerViolationSar,
        2,
      ),
      remediationAr: params.remediationAr,
    });
  };

  // 1. Expired / expiring residency & work permits
  if (expiringOrExpiredDocsCount > 0) {
    pushRisk({
      code: "MHRSD_EXPIRED_DOCS",
      titleAr: "انتهاء أو قرب انتهاء وثائق الإقامة ورخص العمل (المادة 39 / 41)",
      severity: "critical",
      affectedCount: expiringOrExpiredDocsCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.expired_docs[establishmentClass],
      remediationAr:
        "تجديد رخص العمل والإقامات فوراً عبر منصتي قوى ومقيم قبل توقف الخدمات أو فرض الغرامات.",
    });
  }

  // 2. Article 93 statutory deduction cap (>50%) breaches
  if (article93BreachCount > 0) {
    pushRisk({
      code: "MHRSD_ARTICLE_93_DEDUCTION_CAP",
      titleAr: "تجاوز سقف الاستقطاع الشهري 50% من الأجر (المادة 93 من نظام العمل)",
      severity: "critical",
      affectedCount: article93BreachCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.article_93[establishmentClass],
      remediationAr:
        "إعادة جدولة الاستقطاعات والسلف بحيث لا تتجاوز 50% من إجمالي الأجر الشهري قبل اعتماد المسير.",
    });
  }

  // 3. SSOC 2026 localized profession sector quotas
  const sectorEvaluations = evaluateSsocSectorQuotas(safeEmployees);
  for (const sector of sectorEvaluations) {
    if (!sector.compliant && sector.gapCount > 0) {
      pushRisk({
        code: `MHRSD_SSOC_QUOTA_${sector.sectorKey.toUpperCase()}`,
        titleAr: `عجز نسبة التوطين المهني في قطاع ${sector.sectorNameAr} (${sector.actualPct}% مقابل المطلوب ${sector.requiredPct}%)`,
        severity: sector.requiredPct >= 70 ? "critical" : "high",
        affectedCount: sector.gapCount,
        finePerViolationSar: MHRSD_FINES_BY_CLASS.ssoc_quota[establishmentClass],
        remediationAr: `توظيف ${sector.gapCount} موظف سعودي مؤهل في قطاع ${sector.sectorNameAr} وتحديث المسميات المهنية (SSOC) في قوى.`,
      });
    }
  }

  // 4. Employee-level statutory checks (WPS IBAN, Qiwa contracts, GOSI registration, Nitaqat wage floor, probation cap)
  let missingOrInvalidIbanCount = 0;
  let unauthenticatedQiwaCount = 0;
  let unregisteredGosiCount = 0;
  let lowSaudiWageCount = 0;
  let probationBreachCount = 0;

  for (const emp of safeEmployees) {
    // Explicit missing/invalid IBAN or wpsEnrolled === false
    if (emp.wpsEnrolled === false) {
      missingOrInvalidIbanCount += 1;
    } else if (emp.iban === null || emp.iban === "") {
      missingOrInvalidIbanCount += 1;
    } else if (typeof emp.iban === "string") {
      const normalizedIban = emp.iban.replace(/\s+/g, "").toUpperCase();
      if (!/^SA\d{22}$/.test(normalizedIban)) {
        missingOrInvalidIbanCount += 1;
      }
    }

    if (emp.qiwaContractAuthenticated === false || emp.hasQiwaContract === false) {
      unauthenticatedQiwaCount += 1;
    }

    if (emp.gosiRegistered === false) {
      unregisteredGosiCount += 1;
    }

    if (resolveEmployeeIsSaudi(emp)) {
      const wage = resolveEmployeeWageForCompliance(emp);
      if (wage !== null && wage > 0 && wage < 4000) {
        lowSaudiWageCount += 1;
      }
    }

    if (typeof emp.probationDays === "number" && Number.isFinite(emp.probationDays)) {
      const maxProbation = emp.hasWrittenProbationExtension ? 180 : 90;
      if (emp.probationDays > maxProbation) {
        probationBreachCount += 1;
      }
    }
  }

  if (unregisteredGosiCount > 0) {
    pushRisk({
      code: "MHRSD_GOSI_UNREGISTERED",
      titleAr: "عاملون غير مسجلين في المؤسسة العامة للتأمينات الاجتماعية (GOSI)",
      severity: "critical",
      affectedCount: unregisteredGosiCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.gosi_unregistered[establishmentClass],
      remediationAr: "استكمال تسجيل الموظفين في التأمينات الاجتماعية بأجر الاشتراك الفعلي فوراً.",
    });
  }

  if (missingOrInvalidIbanCount > 0) {
    pushRisk({
      code: "MHRSD_WPS_MISSING_IBAN",
      titleAr: "مخالفات حماية الأجور (مدد) — نقص أو عدم صلاحية رقم الآيبان البنكي",
      severity: "high",
      affectedCount: missingOrInvalidIbanCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.wps_iban[establishmentClass],
      remediationAr:
        "استكمال وتوثيق أرقام الآيبان السعودية (24 خانة تبدأ بـ SA) ورفع ملف حماية الأجور عبر مدد.",
    });
  }

  if (unauthenticatedQiwaCount > 0) {
    pushRisk({
      code: "MHRSD_QIWA_UNAUTHENTICATED_CONTRACT",
      titleAr: "عقود عمل غير موثقة إلكترونياً على منصة قوى (Qiwa)",
      severity: "high",
      affectedCount: unauthenticatedQiwaCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.qiwa_contract[establishmentClass],
      remediationAr: "إصدار وتوثيق عقود العمل الموحدة إلكترونياً عبر منصة قوى وموافقة الموظفين عليها.",
    });
  }

  if (lowSaudiWageCount > 0) {
    pushRisk({
      code: "MHRSD_NITAQAT_LOW_SAUDI_WAGE",
      titleAr: "موظفون سعوديون بأجر اشتراك أقل من 4,000 ريال (تأثير سلبي على وزن نطاقات)",
      severity: "medium",
      affectedCount: lowSaudiWageCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.nitaqat_wage[establishmentClass],
      remediationAr:
        "مراجعة أجور الموظفين السعوديين لبلوغ حد 4,000 ريال للاحتساب الكامل (1.0) في نطاقات المطور.",
    });
  }

  if (probationBreachCount > 0) {
    pushRisk({
      code: "MHRSD_ARTICLE_53_PROBATION_CAP",
      titleAr: "تجاوز الحد الأقصى النظامي لفترة التجربة (المادة 53 من نظام العمل)",
      severity: "medium",
      affectedCount: probationBreachCount,
      finePerViolationSar: MHRSD_FINES_BY_CLASS.probation_cap[establishmentClass],
      remediationAr:
        "التأكد من عدم تجاوز فترة التجربة 90 يوماً (أو 180 يوماً كحد أقصى باتفاق مكتوب موثق).",
    });
  }

  // Sort risks by severity then financial exposure descending
  risks.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.estimatedTotalExposureSar - a.estimatedTotalExposureSar;
  });

  const totalViolationsCount = risks.reduce((sum, item) => sum + item.affectedCount, 0);
  const totalEstimatedExposureSar = roundHalfUp(
    risks.reduce((sum, item) => sum + item.estimatedTotalExposureSar, 0),
    2,
  );

  let penaltyPoints = 0;
  for (const risk of risks) {
    if (risk.severity === "critical") {
      penaltyPoints += Math.min(30, 12 + risk.affectedCount * 4);
    } else if (risk.severity === "high") {
      penaltyPoints += Math.min(20, 8 + risk.affectedCount * 3);
    } else {
      penaltyPoints += Math.min(12, 4 + risk.affectedCount * 2);
    }
  }

  const complianceScorePct = roundHalfUp(Math.max(0, Math.min(100, 100 - penaltyPoints)), 2);

  return {
    establishmentClass,
    totalViolationsCount,
    totalEstimatedExposureSar,
    complianceScorePct,
    risks,
  };
}
