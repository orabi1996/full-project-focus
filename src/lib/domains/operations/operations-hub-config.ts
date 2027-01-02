import type { UserRole } from "../../../types";
import { canAccessModule, canManageModule } from "../../auth/permissions";

export type OperationHubDomain = "admin" | "finance";

export type OperationHubScreenId =
  | "leaves"
  | "permissions"
  | "loans"
  | "investigations"
  | "surveys_circulars"
  | "payroll";

export interface OperationHubScreenMeta {
  id: OperationHubScreenId;
  order: number;
  domain: OperationHubDomain;
  domainLabelAr: string;
  titleAr: string;
  shortTitleAr: string;
  titleEn: string;
  subtitleAr: string;
  payrollImpactAr: string;
  quickActionLabelAr: string;
  requiredModule: string;
  manageModule: string;
  legacyRoute: string;
  accentColor: string;
}

export const OPERATION_DOMAIN_META: Record<
  OperationHubDomain,
  { id: OperationHubDomain; labelAr: string; labelEn: string }
> = {
  admin: { id: "admin", labelAr: "الشؤون الإدارية", labelEn: "Administrative" },
  finance: { id: "finance", labelAr: "الشؤون المالية", labelEn: "Financial" },
};

export const OPERATIONS_HUB_SCREENS: readonly OperationHubScreenMeta[] = [
  {
    id: "leaves",
    order: 1,
    domain: "admin",
    domainLabelAr: "إداري",
    titleAr: "تقديم وإدارة الإجازات",
    shortTitleAr: "الإجازات",
    titleEn: "Leaves Management",
    subtitleAr: "طلبات الإجازات، الأرصدة المستحقة حسب نظام العمل، والتقويم التشغيلي",
    payrollImpactAr: "تغذّي الإجازات غير المدفوعة ومخصص الإجازات في مسير الرواتب",
    quickActionLabelAr: "تقديم / مراجعة إجازة",
    requiredModule: "leaves",
    manageModule: "leaves",
    legacyRoute: "/leaves",
    accentColor: "#0D9488",
  },
  {
    id: "permissions",
    order: 2,
    domain: "admin",
    domainLabelAr: "إداري",
    titleAr: "الأذونات والطلبات والاعتمادات",
    shortTitleAr: "الأذونات والطلبات",
    titleEn: "Permissions & Approvals",
    subtitleAr: "أذونات التأخر والخروج المبكر والمأموريات المرتبطة آلياً بالبصمة وسير الموافقات",
    payrollImpactAr: "ترحّل ساعات العمل الإضافي والتأخير المعتمد مباشرة للحضور والمسير",
    quickActionLabelAr: "إذن / طلب اعتماد",
    requiredModule: "workflow",
    manageModule: "workflow",
    legacyRoute: "/workflows",
    accentColor: "#6366F1",
  },
  {
    id: "loans",
    order: 3,
    domain: "finance",
    domainLabelAr: "مالي",
    titleAr: "السلف الجديدة والأقساط",
    shortTitleAr: "السلف",
    titleEn: "Loans & Advances",
    subtitleAr: "إضافة سلفة جديدة، جدولة الأقساط الشهرية، ومراقبة سقف ميزانية الفروع",
    payrollImpactAr: "تخصم الأقساط الشهرية المستحقة تلقائياً ضمن مسير الرواتب",
    quickActionLabelAr: "إضافة سلفة جديدة",
    requiredModule: "loans",
    manageModule: "loans",
    legacyRoute: "/loans",
    accentColor: "#059669",
  },
  {
    id: "investigations",
    order: 4,
    domain: "admin",
    domainLabelAr: "إداري",
    titleAr: "المساءلات والتحقيقات",
    shortTitleAr: "المساءلات",
    titleEn: "Investigations & Disciplinary",
    subtitleAr: "محاضر المساءلة، لجان التحقيق، الإنذارات، لائحة الجزاءات والتظلمات",
    payrollImpactAr: "ترحّل الجزاءات المالية المعتمدة وتوثّق الإنذارات في ملف الموظف",
    quickActionLabelAr: "فتح محضر مساءلة",
    requiredModule: "employee_relations",
    manageModule: "employee_relations",
    legacyRoute: "/employee-relations",
    accentColor: "#DC2626",
  },
  {
    id: "surveys_circulars",
    order: 5,
    domain: "admin",
    domainLabelAr: "إداري",
    titleAr: "الاستبيانات والتعاميم الإدارية",
    shortTitleAr: "الاستبيانات والتعاميم",
    titleEn: "Surveys & Official Circulars",
    subtitleAr: "إصدار التعاميم الإدارية بإقرار القراءة وإطلاق استطلاعات النبض لجميع الفروع",
    payrollImpactAr: "توثّق إقرارات الاطلاع ومستوى الارتباط المؤسسي على مستوى الفروع",
    quickActionLabelAr: "إصدار تعميم / استبيان",
    requiredModule: "engagement",
    manageModule: "engagement",
    legacyRoute: "/engagement",
    accentColor: "#EC4899",
  },
  {
    id: "payroll",
    order: 6,
    domain: "finance",
    domainLabelAr: "مالي",
    titleAr: "تجهيز مسير الرواتب (WPS)",
    shortTitleAr: "مسير الرواتب",
    titleEn: "Payroll Run Preparation",
    subtitleAr: "استوديو مسير الرواتب الشهري، تدرّج التأمينات GOSI، عمولات البنوك، وحماية الأجور",
    payrollImpactAr: "محطة التجميع والإغلاق الشهري لكل مخرجات الإجازات والأذونات والسلف والجزاءات",
    quickActionLabelAr: "تجهيز مسير جديد",
    requiredModule: "payroll",
    manageModule: "payroll",
    legacyRoute: "/payroll",
    accentColor: "#0066FF",
  },
] as const;

const SCREEN_BY_ID: Record<OperationHubScreenId, OperationHubScreenMeta> = Object.fromEntries(
  OPERATIONS_HUB_SCREENS.map((item) => [item.id, item]),
) as Record<OperationHubScreenId, OperationHubScreenMeta>;

export function isValidOperationScreen(value: string | null | undefined): value is OperationHubScreenId {
  return Boolean(value && value in SCREEN_BY_ID);
}

export function getOperationScreenMeta(screenId: OperationHubScreenId): OperationHubScreenMeta {
  return SCREEN_BY_ID[screenId];
}

/**
 * Zero-trust per-tab authorization: every tab inside the Unified Operations Hub
 * requires BOTH access to `operations_hub` AND access to its underlying RBAC module.
 */
export function canAccessOperationScreen(
  role: UserRole,
  screenId: OperationHubScreenId,
): boolean {
  if (!canAccessModule(role, "operations_hub")) return false;
  const meta = SCREEN_BY_ID[screenId];
  return canAccessModule(role, meta.requiredModule);
}

export function canManageOperationScreen(
  role: UserRole,
  screenId: OperationHubScreenId,
): boolean {
  if (!canAccessOperationScreen(role, screenId)) return false;
  const meta = SCREEN_BY_ID[screenId];
  return canManageModule(role, meta.manageModule);
}

export function getAccessibleOperationScreens(role: UserRole): OperationHubScreenMeta[] {
  return OPERATIONS_HUB_SCREENS.filter((item) => canAccessOperationScreen(role, item.id));
}

/**
 * Safely resolves a requested `?screen=` query param against the active role's RBAC matrix.
 * If the user tampers with the URL to request a forbidden module (e.g. payroll_officer -> investigations),
 * returns `deniedRequested` so the UI renders an explicit access-denied notice and never mounts
 * the restricted view or fires its queries.
 */
export function resolveAuthorizedOperationScreen(
  role: UserRole,
  requestedScreen: string | null | undefined,
): {
  screen: OperationHubScreenId | null;
  deniedRequested: OperationHubScreenId | null;
} {
  const accessible = getAccessibleOperationScreens(role);
  if (accessible.length === 0) {
    return {
      screen: null,
      deniedRequested: isValidOperationScreen(requestedScreen) ? requestedScreen : null,
    };
  }

  if (isValidOperationScreen(requestedScreen)) {
    if (canAccessOperationScreen(role, requestedScreen)) {
      return { screen: requestedScreen, deniedRequested: null };
    }
    return {
      screen: accessible[0]!.id,
      deniedRequested: requestedScreen,
    };
  }

  return { screen: accessible[0]!.id, deniedRequested: null };
}
