import type { RequestCategory } from "../../../types";

export type RequestServiceGroupId =
  | "leaves_time"
  | "finance_loans"
  | "dependents_letters"
  | "assets_general";

export interface RequestServiceGroupMeta {
  id: RequestServiceGroupId;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}

export const REQUEST_SERVICE_GROUPS: readonly RequestServiceGroupMeta[] = [
  {
    id: "leaves_time",
    titleAr: "الإجازات والوقت والدوام",
    titleEn: "Leaves, Attendance & Time",
    descriptionAr: "تقديم طلبات الإجازات، تصحيح البصمة، الاستئذان، العمل الإضافي، وتبادل الورديات",
    accentBg: "bg-teal-500/10",
    accentText: "text-teal-700 dark:text-teal-300",
    accentBorder: "border-teal-500/25",
  },
  {
    id: "finance_loans",
    titleAr: "السلف والإعانات والمالية",
    titleEn: "Loans, Aid & Finance",
    descriptionAr: "طلبات السلف المالية وجدول الأقساط، طلبات الإعانات والبدلات، ومطالبات المصروفات",
    accentBg: "bg-indigo-500/10",
    accentText: "text-indigo-700 dark:text-indigo-300",
    accentBorder: "border-indigo-500/25",
  },
  {
    id: "dependents_letters",
    titleAr: "المرافقين والخطابات والوثائق",
    titleEn: "Dependents, Letters & Documents",
    descriptionAr: "طلبات المرافقين والتأشيرات والإقامات، مشاهد التعريف بالراتب، وتجديد الوثائق الرسمية",
    accentBg: "bg-sky-500/10",
    accentText: "text-sky-700 dark:text-sky-300",
    accentBorder: "border-sky-500/25",
  },
  {
    id: "assets_general",
    titleAr: "العهد والطلبات المتنوعة",
    titleEn: "Assets & Miscellaneous Requests",
    descriptionAr: "طلبات صرف العهد والأجهزة، الطلبات الإدارية المتنوعة، وإشعارات إنهاء الخدمة",
    accentBg: "bg-amber-500/10",
    accentText: "text-amber-700 dark:text-amber-300",
    accentBorder: "border-amber-500/25",
  },
] as const;

export interface RequestCatalogItem {
  code: RequestCategory;
  serviceGroup: RequestServiceGroupId;
  nameAr: string;
  nameEn: string;
  shortTagAr: string;
  active: boolean;
  requiredFields: string[];
  attachmentRequirement: "mandatory" | "optional" | "none";
  domainHandler:
    | "leave"
    | "attendance"
    | "expenses"
    | "loans"
    | "payroll"
    | "hrms"
    | "assets"
    | "shifts"
    | "generic";
  employeeVisibility: boolean;
  icon: string;
  descriptionAr: string;
  descriptionEn: string;
  embeddedTab?: "leaves" | "loans";
}

export const CANONICAL_REQUEST_CATALOG: RequestCatalogItem[] = [
  // ── 1. الإجازات والوقت والدوام ─────────────────────────────────────────────
  {
    code: "leave",
    serviceGroup: "leaves_time",
    nameAr: "طلب إجازة",
    nameEn: "Leave Request",
    shortTagAr: "الإجازات",
    active: true,
    requiredFields: ["startDate", "endDate", "leaveTypeId"],
    attachmentRequirement: "optional",
    domainHandler: "leave",
    employeeVisibility: true,
    icon: "Calendar",
    descriptionAr: "إجازة سنوية، مرضية، اضطرارية، أو زواج مرتبطة برصيدك ولائحة الإجازات المعتمدة",
    descriptionEn: "Annual, sick, or emergency leave tied to authoritative leave engine",
    embeddedTab: "leaves",
  },
  {
    code: "attendance_correction",
    serviceGroup: "leaves_time",
    nameAr: "تصحيح حضور / بصمة",
    nameEn: "Attendance Correction",
    shortTagAr: "الحضور",
    active: true,
    requiredFields: ["workDate", "correctionType"],
    attachmentRequirement: "optional",
    domainHandler: "attendance",
    employeeVisibility: true,
    icon: "Clock",
    descriptionAr: "تصحيح بصمة منسية أو تعديل وقت الحضور والانصراف مع إرفاق المبرر",
    descriptionEn: "Correction of missed punch or shift presence with evidence",
  },
  {
    code: "permission_request",
    serviceGroup: "leaves_time",
    nameAr: "طلب استئذان / عمل عن بُعد",
    nameEn: "Permission & Remote Work",
    shortTagAr: "استئذان",
    active: true,
    requiredFields: ["startDate", "hours"],
    attachmentRequirement: "optional",
    domainHandler: "attendance",
    employeeVisibility: true,
    icon: "Clock",
    descriptionAr: "طلب خروج مبكر، تأخر بعذر، أو تصريح عمل عن بُعد ليوم محدد",
    descriptionEn: "Short permission, excused late arrival, or remote work request",
  },
  {
    code: "overtime",
    serviceGroup: "leaves_time",
    nameAr: "طلب عمل إضافي",
    nameEn: "Overtime Request",
    shortTagAr: "إضافي",
    active: true,
    requiredFields: ["workDate", "hours"],
    attachmentRequirement: "optional",
    domainHandler: "attendance",
    employeeVisibility: true,
    icon: "ClockAlert",
    descriptionAr: "اعتماد وتوثيق ساعات العمل الإضافي وفق لوائح الدوام والرواتب",
    descriptionEn: "Request approval for overtime hours per attendance rules",
  },
  {
    code: "shift_swap",
    serviceGroup: "leaves_time",
    nameAr: "طلب تبادل وردية",
    nameEn: "Shift Swap",
    shortTagAr: "الورديات",
    active: true,
    requiredFields: ["myAssignmentId", "targetAssignmentId"],
    attachmentRequirement: "none",
    domainHandler: "shifts",
    employeeVisibility: true,
    icon: "ArrowLeftRight",
    descriptionAr: "تبديل وردية عمل مع زميل ضمن نفس جدول المناوبات المعتمد",
    descriptionEn: "Shift exchange request with a colleague in the published roster",
  },

  // ── 2. السلف والإعانات والمالية ────────────────────────────────────────────
  {
    code: "loan_advance",
    serviceGroup: "finance_loans",
    nameAr: "طلب سلفة مالية",
    nameEn: "Loan Advance",
    shortTagAr: "السلف",
    active: true,
    requiredFields: ["amount", "installmentsCount"],
    attachmentRequirement: "optional",
    domainHandler: "loans",
    employeeVisibility: true,
    icon: "Wallet",
    descriptionAr: "سلفة راتب، سلفة سكن، طوارئ، أو تعليم مرتبطة بلائحة السلف وجدول الأقساط",
    descriptionEn: "Salary advance or loan with installment schedule",
    embeddedTab: "loans",
  },
  {
    code: "aid_allowance",
    serviceGroup: "finance_loans",
    nameAr: "طلب إعانات وبدلات",
    nameEn: "Aid & Allowances Request",
    shortTagAr: "إعانات",
    active: true,
    requiredFields: ["amount", "aidSubtype"],
    attachmentRequirement: "optional",
    domainHandler: "payroll",
    employeeVisibility: true,
    icon: "HandCoins",
    descriptionAr: "طلب إعانة اجتماعية أو طبية، بدل تعليم، إعانة زواج أو مولود، أو بدل استثنائي",
    descriptionEn: "Social/medical aid, education allowance, or exceptional financial support",
  },
  {
    code: "expense_claim",
    serviceGroup: "finance_loans",
    nameAr: "مطالبة استرداد مصروفات",
    nameEn: "Expense Claim",
    shortTagAr: "المصروفات",
    active: true,
    requiredFields: ["amount", "expenseCategoryId"],
    attachmentRequirement: "mandatory",
    domainHandler: "expenses",
    employeeVisibility: true,
    icon: "Receipt",
    descriptionAr: "استرداد نفقات ومصاريف مهام العمل والانتدابات مع إرفاق الفواتير",
    descriptionEn: "Business expense reimbursement request with tax receipts",
  },

  // ── 3. المرافقين والخطابات والوثائق ────────────────────────────────────────
  {
    code: "dependents_request",
    serviceGroup: "dependents_letters",
    nameAr: "طلب مرافقين وتأشيرات",
    nameEn: "Dependents & Visas Request",
    shortTagAr: "المرافقين",
    active: true,
    requiredFields: ["dependentServiceType", "dependentName"],
    attachmentRequirement: "optional",
    domainHandler: "hrms",
    employeeVisibility: true,
    icon: "Users",
    descriptionAr: "زيارة عائلية، استقدام، تجديد إقامة مرافق، خروج وعودة، تأمين طبي، أو تذاكر مرافقين",
    descriptionEn: "Family visit visa, iqama renewal, exit/re-entry, medical insurance, or tickets",
  },
  {
    code: "salary_certificate",
    serviceGroup: "dependents_letters",
    nameAr: "خطاب تعريف بالراتب / شهادة",
    nameEn: "Salary Certificate",
    shortTagAr: "خطابات",
    active: true,
    requiredFields: ["purpose"],
    attachmentRequirement: "none",
    domainHandler: "payroll",
    employeeVisibility: true,
    icon: "FileText",
    descriptionAr: "إصدار خطاب تعريف بالراتب أو شهادة خبرة موجهة للبنوك أو الجهات الحكومية والسفارات",
    descriptionEn: "Official salary letter addressed to bank or governmental authority",
  },
  {
    code: "document_request",
    serviceGroup: "dependents_letters",
    nameAr: "طلب وثيقة / تجديد مستند",
    nameEn: "Document & Renewal Request",
    shortTagAr: "وثائق",
    active: true,
    requiredFields: ["documentType"],
    attachmentRequirement: "optional",
    domainHandler: "hrms",
    employeeVisibility: true,
    icon: "FileCheck",
    descriptionAr: "تجديد إقامة، إصدار بطاقة عمل، شهادة تأمينات، أو تحديث مستند رسمي بالملف",
    descriptionEn: "Iqama renewal, work ID card, GOSI certificate, or official document update",
  },

  // ── 4. العهد والطلبات المتنوعة ─────────────────────────────────────────────
  {
    code: "asset_request",
    serviceGroup: "assets_general",
    nameAr: "طلب صرف عهدة / جهاز",
    nameEn: "Asset Request",
    shortTagAr: "العهد",
    active: true,
    requiredFields: ["assetType", "reason"],
    attachmentRequirement: "optional",
    domainHandler: "assets",
    employeeVisibility: true,
    icon: "Laptop",
    descriptionAr: "طلب استلام حاسوب محمول، هاتف عمل، شريحة بيانات، أو عهدة وظيفية",
    descriptionEn: "Request for work laptop, phone, or company asset",
  },
  {
    code: "general",
    serviceGroup: "assets_general",
    nameAr: "طلبات متنوعة وإدارية",
    nameEn: "Miscellaneous & General Request",
    shortTagAr: "متنوعة",
    active: true,
    requiredFields: ["reason"],
    attachmentRequirement: "optional",
    domainHandler: "generic",
    employeeVisibility: true,
    icon: "Sparkles",
    descriptionAr: "أي طلب إداري أو خدمي متنوع غير مدرج ضمن الفئات الأخرى وفق مسار الاعتماد",
    descriptionEn: "General administrative or miscellaneous service request",
  },
  {
    code: "resignation",
    serviceGroup: "assets_general",
    nameAr: "إشعار استقالة / إنهاء خدمة",
    nameEn: "Resignation Notice",
    shortTagAr: "إنهاء خدمة",
    active: true,
    requiredFields: ["effectiveDate", "reason"],
    attachmentRequirement: "optional",
    domainHandler: "hrms",
    employeeVisibility: true,
    icon: "UserX",
    descriptionAr: "تقديم إشعار رغبة في إنهاء العقد وبدء فترة الإنذار وإجراءات إخلاء الطرف",
    descriptionEn: "Contract termination notice and statutory notice period",
  },
];

export function getRequestCatalogItem(code: RequestCategory | string): RequestCatalogItem {
  const normalized =
    code === "attendance_fix"
      ? "attendance_correction"
      : code === "advance"
        ? "loan_advance"
        : code === "expense"
          ? "expense_claim"
          : code;

  const item = CANONICAL_REQUEST_CATALOG.find((c) => c.code === normalized);
  if (!item) {
    return {
      code: (normalized || "general") as RequestCategory,
      serviceGroup: "assets_general",
      nameAr: String(code || "طلب خدمة"),
      nameEn: String(code || "Service request"),
      shortTagAr: "خدمة",
      active: true,
      requiredFields: [],
      attachmentRequirement: "optional",
      domainHandler: "generic",
      employeeVisibility: true,
      icon: "FileCheck",
      descriptionAr: "طلب خدمة إدارية",
      descriptionEn: "Service request",
    };
  }
  return item;
}
