/**
 * MadarX HRMS — SDAIA PDPL Consent Tracker, Retention Rules & DSAR Domain Engine
 * Reference: Royal Decree M/19 (1443H), amended by M/148 (1444H), SDAIA Implementing Regulations,
 * and docs/pilot-pack/05-pdpl-compliance-pack.md.
 */

export type PdplRequestType =
  | "access"
  | "correction"
  | "erasure"
  | "withdraw_consent"
  | "portability";

export type PdplConsentPurpose =
  | "optional_profile_photo"
  | "talent_pool_retention"
  | "optional_ai_analytics"
  | "internal_announcements";

export type PdplDataCategory =
  | "payroll_financial"
  | "employee_relations_audit"
  | "employment_contract"
  | "attendance_gps"
  | "candidate_talent_pool"
  | "optional_preferences";

export const PDPL_DSAR_SLA_DAYS = 30 as const;

export const VALID_PDPL_REQUEST_TYPES: readonly PdplRequestType[] = [
  "access",
  "correction",
  "erasure",
  "withdraw_consent",
  "portability",
] as const;

export interface PdplConsentRecord {
  id: string;
  subjectId: string;
  purpose: PdplConsentPurpose;
  labelAr: string;
  descriptionAr: string;
  granted: boolean;
  legalBasis: "explicit_consent";
  updatedAt: string;
  withdrawable: true;
}

export interface PdplDsarRequest {
  readonly id: string;
  readonly referenceNo: string;
  readonly subjectId: string;
  readonly subjectName: string;
  readonly requestType: PdplRequestType;
  readonly details: string;
  readonly status: "submitted";
  readonly submittedAt: string;
  readonly dueDate: string;
  readonly slaDays: typeof PDPL_DSAR_SLA_DAYS;
  readonly statutoryNoteAr: string;
}

export interface CreateDsarRequestInput {
  subjectId: string;
  subjectName: string;
  requestType: PdplRequestType;
  details: string;
  submittedAtIso?: string;
}

export interface PdplRetentionRule {
  category: PdplDataCategory;
  titleAr: string;
  retentionPeriodAr: string;
  retentionMonths: number;
  legalBasisAr: string;
  statutoryReferenceAr: string;
  erasureAllowedDuringRetention: boolean;
}

export interface ErasureEligibilityResult {
  category: PdplDataCategory;
  eligible: boolean;
  action:
    | "delete_or_anonymize"
    | "restricted_statutory_retention"
    | "pseudonymize_preserving_hash_chain";
  retentionPeriodAr: string;
  legalBasisAr: string;
  explanationAr: string;
}

export const PDPL_REQUEST_TYPE_META: Record<
  PdplRequestType,
  { labelAr: string; articleAr: string; descriptionAr: string }
> = {
  access: {
    labelAr: "طلب الوصول إلى البيانات الشخصية",
    articleAr: "المادة (14) من نظام حماية البيانات الشخصية",
    descriptionAr: "الاطلاع على بياناتك الشخصية المعالجة في النظام والأساس النظامي لمعالجتها.",
  },
  portability: {
    labelAr: "طلب نسخة مقروءة من البيانات (Portability)",
    articleAr: "المادة (15) من نظام حماية البيانات الشخصية",
    descriptionAr: "استلام نسخة واضحة ومقروءة من بياناتك الشخصية بصيغة PDF أو CSV أو JSON.",
  },
  correction: {
    labelAr: "طلب تصحيح أو تحديث البيانات",
    articleAr: "المادة (17) من نظام حماية البيانات الشخصية",
    descriptionAr: "تصحيح أو إكمال أو تحديث أي بيانات شخصية غير دقيقة أو غير مكتملة.",
  },
  erasure: {
    labelAr: "طلب إتلاف البيانات الشخصية",
    articleAr: "المادة (18) من نظام حماية البيانات الشخصية",
    descriptionAr:
      "طلب إتلاف البيانات التي لم يعد هناك مسوغ نظامي أو تعاقدي للاحتفاظ بها مع مراعاة مدد الحفظ النظامية.",
  },
  withdraw_consent: {
    labelAr: "سحب الموافقة على المعالجة الاختيارية",
    articleAr: "المادة (5/2) واللائحة التنفيذية لنظام حماية البيانات الشخصية",
    descriptionAr:
      "إيقاف المعالجة القائمة على الموافقة الصريحة (مثل بنك المواهب أو الصورة الاختيارية) دون المساس بعقد العمل.",
  },
};

/**
 * Statutory retention summary aligned with docs/pilot-pack/05-pdpl-compliance-pack.md (RoPA-01..12).
 */
export const PDPL_RETENTION_SUMMARY: readonly PdplRetentionRule[] = [
  {
    category: "payroll_financial",
    titleAr: "سجلات الرواتب والبدلات وحماية الأجور (WPS / GOSI)",
    retentionPeriodAr: "10 سنوات",
    retentionMonths: 120,
    legalBasisAr: "التزام نظامي (نظام الدفاتر التجارية، الزكاة والضريبة، والتأمينات الاجتماعية)",
    statutoryReferenceAr: "ROPA-05 — حفظ مالي إلزامي 10 سنوات",
    erasureAllowedDuringRetention: false,
  },
  {
    category: "employee_relations_audit",
    titleAr: "علاقات الموظفين والتحقيقات وسجل التدقيق التشفيري (Audit Trail)",
    retentionPeriodAr: "5 سنوات",
    retentionMonths: 60,
    legalBasisAr: "التزام نظامي (نظام العمل السعودي م/66–72 وضوابط الأمن السيبراني NCA ECC)",
    statutoryReferenceAr: "ROPA-07 & ROPA-12 — حفظ إلزامي 5 سنوات (سجل Append-Only)",
    erasureAllowedDuringRetention: false,
  },
  {
    category: "employment_contract",
    titleAr: "ملف الموظف وعقود العمل الموثقة (قوى / الوثائق)",
    retentionPeriodAr: "مدة الخدمة + 5 سنوات",
    retentionMonths: 60,
    legalBasisAr: "تنفيذ عقد العمل والتزام نظامي (نظام العمل السعودي ومنصة قوى)",
    statutoryReferenceAr: "ROPA-02 & ROPA-06",
    erasureAllowedDuringRetention: false,
  },
  {
    category: "attendance_gps",
    titleAr: "سجلات الحضور والانصراف والتحقق الجغرافي لحظة البصمة (GPS)",
    retentionPeriodAr: "3 سنوات (أو 5 سنوات عند النزاع)",
    retentionMonths: 36,
    legalBasisAr: "تنفيذ عقد العمل والتزام نظامي (ساعات العمل والإضافي م/98–107)",
    statutoryReferenceAr: "ROPA-03",
    erasureAllowedDuringRetention: false,
  },
  {
    category: "candidate_talent_pool",
    titleAr: "بيانات المرشحين غير المقبولين في بنك المواهب",
    retentionPeriodAr: "12 شهراً بموافقة صريحة",
    retentionMonths: 12,
    legalBasisAr: "موافقة صريحة قابلة للسحب في أي وقت (المادة 5 من PDPL)",
    statutoryReferenceAr: "ROPA-01 — 12 شهراً ثم إتلاف أو إخفاء هوية",
    erasureAllowedDuringRetention: true,
  },
  {
    category: "optional_preferences",
    titleAr: "البيانات والتفضيلات الاختيارية (الصورة الشخصية / تحليلات AI غير الإلزامية)",
    retentionPeriodAr: "حتى سحب الموافقة",
    retentionMonths: 0,
    legalBasisAr: "موافقة صريحة قابلة للسحب الفوري",
    statutoryReferenceAr: "PDPL المادة (5/2)",
    erasureAllowedDuringRetention: true,
  },
] as const;

/**
 * Calculates the statutory 30-calendar-day DSAR due date cleanly in UTC.
 * Throws RangeError if submittedAtIso is not a valid ISO/date timestamp.
 */
export function calculateDsarDueDate(submittedAtIso: string): string {
  const trimmed = (submittedAtIso || "").trim();
  if (!trimmed) {
    throw new RangeError("تاريخ تقديم الطلب مطلوب لحساب مهلة الاستجابة النظامية.");
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError(`تاريخ تقديم الطلب غير صالح: ${submittedAtIso}`);
  }

  const dueUtcMs = Date.UTC(
    parsed.getUTCFullYear(),
    parsed.getUTCMonth(),
    parsed.getUTCDate() + PDPL_DSAR_SLA_DAYS,
    parsed.getUTCHours(),
    parsed.getUTCMinutes(),
    parsed.getUTCSeconds(),
    parsed.getUTCMilliseconds(),
  );

  return new Date(dueUtcMs).toISOString();
}

/**
 * Evaluates whether a given data category is eligible for immediate erasure under PDPL Article 18
 * or subject to statutory retention exceptions (e.g. 10-year payroll, 5-year ER/append-only audit logs).
 */
export function evaluateErasureEligibility(
  category: PdplDataCategory,
): ErasureEligibilityResult {
  const rule = PDPL_RETENTION_SUMMARY.find((item) => item.category === category);

  switch (category) {
    case "payroll_financial":
      return {
        category,
        eligible: false,
        action: "restricted_statutory_retention",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "10 سنوات",
        legalBasisAr: rule?.legalBasisAr ?? "نظام الدفاتر التجارية والزكاة والضريبة",
        explanationAr:
          "لا يجوز إتلاف سجلات الرواتب والبدلات وحماية الأجور (WPS) وGOSI قبل انقضاء مدة الحفظ النظامية الإلزامية البالغة 10 سنوات وفق نظام الدفاتر التجارية ونظام الزكاة والضريبة (استثناء المادة 18 من PDPL).",
      };

    case "employee_relations_audit":
      return {
        category,
        eligible: false,
        action: "pseudonymize_preserving_hash_chain",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "5 سنوات",
        legalBasisAr: rule?.legalBasisAr ?? "نظام العمل وضوابط الأمن السيبراني NCA ECC",
        explanationAr:
          "تخضع ملفات علاقات الموظفين والتحقيقات وسجلات التدقيق التشفيرية (Append-Only Hash Chain) لحفظ إلزامي لمدة 5 سنوات ولا تُحذف فعلياً حفاظاً على سلامة السلسلة التشفيرية؛ وعند انتهاء المدة النظامية يُطبّق إخفاء الهوية المرجعي دون كسر السجل.",
      };

    case "employment_contract":
      return {
        category,
        eligible: false,
        action: "restricted_statutory_retention",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "مدة الخدمة + 5 سنوات",
        legalBasisAr: rule?.legalBasisAr ?? "نظام العمل السعودي ومنصة قوى",
        explanationAr:
          "لا يمكن إتلاف بيانات العقد والملف الوظيفي أثناء سريان علاقة العمل أو خلال 5 سنوات بعد انتهاء الخدمة التزاماً بنظام العمل السعودي ومتطلبات التوثيق في قوى.",
      };

    case "attendance_gps":
      return {
        category,
        eligible: false,
        action: "restricted_statutory_retention",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "3 سنوات (أو 5 سنوات عند النزاع)",
        legalBasisAr: rule?.legalBasisAr ?? "نظام العمل السعودي (م/98–107)",
        explanationAr:
          "تُحفظ سجلات الحضور والانصراف ونقاط التحقق الجغرافي (لحظة البصمة فقط) لمدة 3 سنوات (أو 5 سنوات عند وجود نزاع عمالي قائم) التزاماً بمتطلبات إثبات ساعات العمل والإضافي.",
      };

    case "candidate_talent_pool":
      return {
        category,
        eligible: true,
        action: "delete_or_anonymize",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "12 شهراً بموافقة صريحة",
        legalBasisAr: rule?.legalBasisAr ?? "الموافقة الصريحة للمرشح",
        explanationAr:
          "مؤهلة للإتلاف الفوري أو إخفاء الهوية: يحق للمرشح غير المقبول سحب موافقته على الاحتفاظ بسيرته الذاتية في بنك المواهب (12 شهراً) ليتم حذف ملفاته وإخفاء هويته فوراً.",
      };

    case "optional_preferences":
      return {
        category,
        eligible: true,
        action: "delete_or_anonymize",
        retentionPeriodAr: rule?.retentionPeriodAr ?? "حتى سحب الموافقة",
        legalBasisAr: rule?.legalBasisAr ?? "الموافقة الصريحة",
        explanationAr:
          "مؤهلة للإتلاف أو الإيقاف الفوري: يمكن سحب الموافقة وحذف البيانات الاختيارية غير اللازمة لعقد العمل أو الالتزامات النظامية في أي وقت.",
      };
  }
}

/**
 * Validates input and constructs an immutable initial DSAR request record with status "submitted"
 * and an exact 30-calendar-day SLA due date.
 */
export function createDsarRequestRecord(
  input: CreateDsarRequestInput,
): PdplDsarRequest {
  const subjectId = (input.subjectId || "").trim();
  if (!subjectId) {
    throw new Error("معرف صاحب البيانات مطلوب لتسجيل طلب الخصوصية.");
  }

  const subjectName = (input.subjectName || "").trim();
  if (!subjectName) {
    throw new Error("اسم مقدم الطلب مطلوب لتسجيل طلب الخصوصية.");
  }

  if (!VALID_PDPL_REQUEST_TYPES.includes(input.requestType)) {
    throw new Error(`نوع طلب حماية البيانات غير مدعوم: ${String(input.requestType)}`);
  }

  const details = (input.details || "").trim();
  if (details.length < 5) {
    throw new Error("يرجى كتابة تفاصيل واضحة للطلب (5 أحرف على الأقل) لتمكين فريق الخصوصية من المعالجة.");
  }
  if (details.length > 2000) {
    throw new Error("تفاصيل الطلب تجاوزت الحد الأقصى المسموح به (2000 حرف).");
  }

  const submittedAt = input.submittedAtIso
    ? new Date(input.submittedAtIso).toISOString()
    : new Date().toISOString();
  const dueDate = calculateDsarDueDate(submittedAt);
  const year = new Date(submittedAt).getUTCFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const id = `dsar-${Date.now()}-${suffix}`;

  const statutoryNoteAr =
    input.requestType === "erasure"
      ? "تُعالج طلبات الإتلاف خلال 30 يوماً مع مراعاة استثناءات الحفظ النظامي الإلزامي (10 سنوات للرواتب، 5 سنوات للتحقيقات وسجلات التدقيق Append-Only)."
      : "تلتزم جهة التحكم بالرد خلال 30 يوماً تقويمياً وفق نظام حماية البيانات الشخصية، مع حقك في التظلم لدى سدايا (sdaia.gov.sa).";

  return Object.freeze({
    id,
    referenceNo: `DSAR-${year}-${suffix}`,
    subjectId,
    subjectName,
    requestType: input.requestType,
    details,
    status: "submitted" as const,
    submittedAt,
    dueDate,
    slaDays: PDPL_DSAR_SLA_DAYS,
    statutoryNoteAr,
  });
}

/**
 * Creates default optional (non-mandatory) consent records for an employee or user.
 */
export function createDefaultPdplConsents(
  subjectId: string,
  timestampIso: string = new Date().toISOString(),
): PdplConsentRecord[] {
  return [
    {
      id: `consent-${subjectId}-photo`,
      subjectId,
      purpose: "optional_profile_photo",
      labelAr: "عرض الصورة الشخصية الاختيارية في الدليل الداخلي",
      descriptionAr: "السماح بإظهار صورتك الشخصية الاختيارية لزملاء العمل في الدليل المؤسسي.",
      granted: false,
      legalBasis: "explicit_consent",
      updatedAt: timestampIso,
      withdrawable: true,
    },
    {
      id: `consent-${subjectId}-ai`,
      subjectId,
      purpose: "optional_ai_analytics",
      labelAr: "تحليلات المساعد الذكي التطويرية غير الإلزامية",
      descriptionAr:
        "المشاركة في الملخصات التطويرية الداخلية مع الإشراف البشري الإلزامي وعدم إرسال أي بيانات شخصية لمزودين خارجيين.",
      granted: true,
      legalBasis: "explicit_consent",
      updatedAt: timestampIso,
      withdrawable: true,
    },
    {
      id: `consent-${subjectId}-announcements`,
      subjectId,
      purpose: "internal_announcements",
      labelAr: "إشعارات التقدير والمبادرات الداخلية الاختيارية",
      descriptionAr: "استلام تنبيهات التقدير والمبادرات الثقافية والفعاليات غير الإلزامية داخل المنشأة.",
      granted: true,
      legalBasis: "explicit_consent",
      updatedAt: timestampIso,
      withdrawable: true,
    },
  ];
}
