import React from "react";
import { useApp } from "../../lib/context/AppContext";
import { IconSymbol, type IconSource } from "../ui/IconSymbol";
import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Badge } from "../ui/badge";
import { shouldShowInSidebar } from "../../lib/auth/permissions";
import { AppLogo } from "../common/AppLogo";

import { MODULE_ROUTE_MAP } from "../../lib/router/legacy-hash";

interface AppSidebarProps {
  currentTab?: string;
  currentPath?: string;
  currentSearch?: string;
  onSelectTab?: (tabId: string) => void;
  onNavigate?: (path: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

interface NavItemConfig {
  id: string;
  route?: string;
  label: string;
  iconName: string;
  iconSource: IconSource;
  accentColor?: string;
  badge?: string | number;
  badgeVariant?: "default" | "secondary" | "destructive" | "outline";
  children?: NavItemConfig[];
  testId?: string;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentTab,
  currentPath,
  currentSearch = "",
  onSelectTab,
  onNavigate,
  collapsed,
  onToggleCollapse,
  mobileOpen = false,
  onMobileClose,
}) => {
  const { language, direction, t, employees, requests, attendanceRecords, currentRole, currentUser } = useApp();
  const activePath = currentPath || (currentTab ? MODULE_ROUTE_MAP[currentTab] : "/dashboard");
  const activeSearchParams = React.useMemo(
    () => new URLSearchParams(currentSearch),
    [currentSearch],
  );
  const activeOperationsScreen = activePath === "/operations-hub" ? activeSearchParams.get("screen") : null;
  const [openMenus, setOpenMenus] = React.useState<Record<string, boolean>>({});
  const toggleMenu = (menuId: string) => {
    setOpenMenus((prev) => ({ ...prev, [menuId]: !prev[menuId] }));
  };

  const activeEmployeeIds = React.useMemo(
    () => new Set(employees.map((e) => e.id)),
    [employees],
  );
  const todayLocalIso = React.useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, []);

  const directReportIds = React.useMemo(
    () =>
      currentRole === "line_manager" && currentUser?.id
        ? new Set(employees.filter((e) => e.managerId === currentUser.id).map((e) => e.id))
        : new Set<string>(),
    [employees, currentRole, currentUser?.id],
  );

  // Only count real actionable pending requests belonging to active existing employees
  // For regular employees: strictly own pending requests; for line_manager: strictly direct reports' pending requests
  const pendingRequestsCount = React.useMemo(
    () =>
      requests.filter((r) => {
        const ownerId = r.employeeId || r.requesterId;
        const isPending =
          r.status === "pending_approval" || (r.status as string) === "pending";
        if (!isPending) return false;
        if (currentRole === "employee") {
          return Boolean(currentUser?.id) && ownerId === currentUser.id;
        }
        if (currentRole === "line_manager") {
          return Boolean(ownerId && directReportIds.has(ownerId));
        }
        return (
          r.status === "pending_approval" &&
          String(r.type) !== "attendance_fix" &&
          Boolean(ownerId && activeEmployeeIds.has(ownerId))
        );
      }).length,
    [requests, activeEmployeeIds, directReportIds, currentRole, currentUser?.id],
  );

  // Only count today's late attendance records belonging to active existing employees
  // For regular employees: own record only; for line_manager: direct reports + self only
  const lateAttendanceCount = React.useMemo(
    () =>
      attendanceRecords.filter((a) => {
        if (a.status !== "late" || a.workDate !== todayLocalIso) return false;
        if (currentRole === "employee") {
          return Boolean(currentUser?.id) && a.employeeId === currentUser.id;
        }
        if (currentRole === "line_manager") {
          return (
            directReportIds.has(a.employeeId) ||
            (Boolean(currentUser?.id) && a.employeeId === currentUser.id)
          );
        }
        return activeEmployeeIds.has(a.employeeId);
      }).length,
    [attendanceRecords, todayLocalIso, activeEmployeeIds, directReportIds, currentRole, currentUser?.id],
  );

  const adminAlertsCount = pendingRequestsCount + lateAttendanceCount;

  const navGroups: { groupTitle: string; items: NavItemConfig[] }[] = [
    {
      groupTitle: language === "ar" ? "الرئيسية" : "General",
      items: [
        {
          id: "dashboard",
          label: t.nav.dashboard,
          iconName: "dashboard",
          iconSource: "material",
          accentColor: "#0066FF",
        },
      ],
    },
    {
      groupTitle: language === "ar" ? "الأقسام الرئيسية" : "Core Suites",
      items: [
        {
          id: "pillar_admin",
          testId: "sidebar-pillar-admin",
          label: language === "ar" ? "الشؤون الإدارية" : "Administrative Affairs",
          iconName: "assignment",
          iconSource: "material",
          accentColor: "#0066FF",
          badge: adminAlertsCount > 0 ? adminAlertsCount : undefined,
          badgeVariant: "destructive",
          children: [
            {
              id: "employees",
              label: t.nav.employees,
              iconName: "badge",
              iconSource: "material",
              accentColor: "#0066FF",
            },
            {
              id: "leaves",
              route: "/operations-hub?screen=leaves",
              label: language === "ar" ? "تقديم وإدارة الإجازات" : t.nav.leaves,
              iconName: "event_available",
              iconSource: "material",
              accentColor: "#0D9488",
            },
            {
              id: "workflow",
              route: "/operations-hub?screen=permissions",
              label: language === "ar" ? "الأذونات والطلبات" : t.nav.workflow,
              iconName: "approval_delegation",
              iconSource: "material",
              accentColor: "#6366F1",
              badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
              badgeVariant: "destructive",
            },
            {
              id: "attendance",
              label: t.nav.attendance,
              iconName: "schedule",
              iconSource: "material",
              accentColor: "#0284C7",
              badge: lateAttendanceCount > 0 ? lateAttendanceCount : undefined,
              badgeVariant: "secondary",
            },
            {
              id: "shifts",
              label: t.nav.shifts,
              iconName: "calendar_month",
              iconSource: "material",
              accentColor: "#0284C7",
            },
            {
              id: "employee_relations",
              route: "/operations-hub?screen=investigations",
              label: language === "ar" ? "المساءلات والتحقيقات" : "Investigations & ER",
              iconName: "gavel",
              iconSource: "material",
              accentColor: "#DC2626",
            },
            {
              id: "engagement",
              route: "/operations-hub?screen=surveys_circulars",
              label: language === "ar" ? "الاستبيانات والتعاميم" : "Surveys & Circulars",
              iconName: "campaign",
              iconSource: "material",
              accentColor: "#EC4899",
            },
            {
              id: "documents",
              label: t.nav.documents,
              iconName: "folder_shared",
              iconSource: "material",
              accentColor: "#2563EB",
            },
            {
              id: "assets",
              label: t.nav.assets,
              iconName: "devices",
              iconSource: "material",
              accentColor: "#D97706",
            },
          ],
        },
        {
          id: "pillar_finance",
          testId: "sidebar-pillar-finance",
          label: language === "ar" ? "الشؤون المالية والرواتب" : "Financial Affairs & Payroll",
          iconName: "account_balance_wallet",
          iconSource: "material",
          accentColor: "#059669",
          children: [
            {
              id: "payroll",
              route: "/operations-hub?screen=payroll",
              label: language === "ar" ? "تجهيز مسير الرواتب" : t.nav.payroll,
              iconName: "account_balance_wallet",
              iconSource: "material",
              accentColor: "#059669",
            },
            {
              id: "loans",
              route: "/operations-hub?screen=loans",
              label: language === "ar" ? "السلف والأقساط" : t.nav.loans,
              iconName: "credit_card",
              iconSource: "material",
              accentColor: "#059669",
            },
            {
              id: "compensation",
              label: (t.nav as any).compensation || (language === "ar" ? "التعويضات والمزايا" : "Compensation & Benefits"),
              iconName: "payments",
              iconSource: "material",
              accentColor: "#059669",
            },
            {
              id: "expenses",
              label: t.nav.expenses,
              iconName: "receipt_long",
              iconSource: "material",
              accentColor: "#10B981",
            },
            {
              id: "country-packs",
              label: (t.nav as any).country_packs || (language === "ar" ? "حزم الدول والامتثال" : "Country Packs & Compliance"),
              iconName: "public",
              iconSource: "material",
              accentColor: "#0284C7",
            },
            {
              id: "integrations",
              label: t.nav.integrations,
              iconName: "hub",
              iconSource: "material",
              accentColor: "#2563EB",
            },
          ],
        },
        {
          id: "pillar_talent",
          testId: "sidebar-pillar-talent",
          label: language === "ar" ? "المواهب وتطوير الأداء" : "Talent & Performance",
          iconName: "workspace_premium",
          iconSource: "material",
          accentColor: "#7C3AED",
          children: [
            {
              id: "ats",
              label: t.nav.ats,
              iconName: "person_search",
              iconSource: "material",
              accentColor: "#7C3AED",
            },
            {
              id: "onboarding",
              label: (t.nav as any).onboarding || (language === "ar" ? "التهيئة والتجربة" : "Onboarding"),
              iconName: "how_to_reg",
              iconSource: "material",
              accentColor: "#10B981",
            },
            {
              id: "movements",
              label: (t.nav as any).movements || (language === "ar" ? "تنقلات الموظفين" : "Movements"),
              iconName: "swap_horiz",
              iconSource: "material",
              accentColor: "#8B5CF6",
            },
            {
              id: "performance",
              label: t.nav.performance,
              iconName: "trending_up",
              iconSource: "material",
              accentColor: "#06B6D4",
            },
            {
              id: "workforce",
              label: t.nav.workforce,
              iconName: "monitoring",
              iconSource: "material",
              accentColor: "#0066FF",
            },
            {
              id: "learning",
              label: (t.nav as any).learning || (language === "ar" ? "التدريب والمهارات" : "Learning & Skills"),
              iconName: "school",
              iconSource: "material",
              accentColor: "#8B5CF6",
            },
            {
              id: "talent",
              label: (t.nav as any).talent || (language === "ar" ? "المواهب والتعاقب" : "Talent & Succession"),
              iconName: "workspace_premium",
              iconSource: "material",
              accentColor: "#F59E0B",
            },
          ],
        },
        {
          id: "pillar_governance",
          testId: "sidebar-pillar-governance",
          label: language === "ar" ? "التقارير والحوكمة" : "Reports & Governance",
          iconName: "analytics",
          iconSource: "material",
          accentColor: "#1D4ED8",
          children: [
            {
              id: "reports",
              label: t.nav.reports,
              iconName: "analytics",
              iconSource: "material",
              accentColor: "#1D4ED8",
            },
            {
              id: "audit",
              label: t.nav.audit,
              iconName: "verified_user",
              iconSource: "material",
              accentColor: "#475569",
            },
            {
              id: "ai-copilot",
              label: (t.nav as any).ai_copilot || (language === "ar" ? "مساعد Focus HRMS الذكي" : "Focus HRMS AI Copilot"),
              iconName: "smart_toy",
              iconSource: "material",
              accentColor: "#8B5CF6",
            },
            {
              id: "data-update",
              label:
                language === "ar"
                  ? "استيراد / رفع البيانات (Excel)"
                  : "Import / Upload Data via Excel Sheet",
              iconName: "upload_file",
              iconSource: "material",
              accentColor: "#059669",
            },
          ],
        },
        {
          id: "pillar_setup",
          testId: "sidebar-pillar-setup",
          label: language === "ar" ? "التهيئة واللوائح وإعدادات النظام" : "Setup, Regulations & Settings",
          iconName: "gavel",
          iconSource: "material",
          accentColor: "#0EA5E9",
          badge: language === "ar" ? "اللوائح" : "Setup",
          badgeVariant: "secondary",
          children: [
            {
              id: "regulations_setup",
              label: language === "ar" ? "تهيئة اللوائح" : "Regulations Setup",
              iconName: "gavel",
              iconSource: "material",
              accentColor: "#0EA5E9",
              badge: language === "ar" ? "11 لائحة" : "11 Rules",
              badgeVariant: "secondary",
            },
            {
              id: "basic_data_setup",
              label: language === "ar" ? "تهيئة البيانات الأساسية" : "Basic Data Setup",
              iconName: "settings_applications",
              iconSource: "material",
              accentColor: "#0066FF",
              badge: language === "ar" ? "أساسي" : "Core",
              badgeVariant: "secondary",
            },
            {
              id: "setup",
              label: language === "ar" ? "سياسات وحدات النظام" : t.nav.setup,
              iconName: "tune",
              iconSource: "material",
              accentColor: "#64748B",
              badge: language === "ar" ? "السياسات" : "Policies",
              badgeVariant: "outline",
            },
            {
              id: "organization",
              label: t.nav.organization,
              iconName: "corporate_fare",
              iconSource: "material",
              accentColor: "#0066FF",
            },
            {
              id: "rbac",
              label: t.nav.rbac,
              iconName: "admin_panel_settings",
              iconSource: "material",
              accentColor: "#7C3AED",
            },
          ],
        },
      ],
    },
    {
      groupTitle: language === "ar" ? "الخدمة الذاتية" : "Self-Service",
      items: [
        {
          id: "ess",
          label: t.nav.ess,
          iconName: "smartphone",
          iconSource: "material",
          accentColor: "#0284C7",
          badge: "ESS",
          badgeVariant: "default",
        },
      ],
    },
  ];

  const employeeNavGroups: { groupTitle: string; items: NavItemConfig[] }[] = [
    {
      groupTitle: language === "ar" ? "مساحتي اليومية" : "My Workspace",
      items: [
        {
          id: "dashboard",
          label: language === "ar" ? "الرئيسية" : t.nav.dashboard,
          iconName: "dashboard",
          iconSource: "material",
          accentColor: "#0066FF",
        },
        {
          id: "workflow",
          label: language === "ar" ? "الطلبات والاعتمادات" : t.nav.workflow,
          iconName: "approval_delegation",
          iconSource: "material",
          accentColor: "#6366F1",
          badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
          badgeVariant: "destructive",
        },
        {
          id: "ess",
          label: t.nav.ess,
          iconName: "smartphone",
          iconSource: "material",
          accentColor: "#0284C7",
          badge: "ESS",
          badgeVariant: "default",
        },
      ],
    },
    {
      groupTitle: language === "ar" ? "سجلّي ووثائقي" : "My Records",
      items: [
        {
          id: "attendance",
          label: language === "ar" ? "حضوري وانصرافي" : t.nav.attendance,
          iconName: "schedule",
          iconSource: "material",
          accentColor: "#0284C7",
          badge: lateAttendanceCount > 0 ? lateAttendanceCount : undefined,
          badgeVariant: "secondary",
        },
        {
          id: "documents",
          label: language === "ar" ? "وثائقي وشهاداتي" : t.nav.documents,
          iconName: "folder_shared",
          iconSource: "material",
          accentColor: "#2563EB",
        },
      ],
    },
  ];

  const managerNavGroups: { groupTitle: string; items: NavItemConfig[] }[] = [
    {
      groupTitle: language === "ar" ? "إدارة فريقي" : "My Team",
      items: [
        {
          id: "dashboard",
          label: language === "ar" ? "لوحة المدير" : t.nav.dashboard,
          iconName: "dashboard",
          iconSource: "material",
          accentColor: "#0066FF",
        },
        {
          id: "my_team",
          route: "/employees",
          label: language === "ar" ? "فريقي المباشر" : "My Direct Team",
          iconName: "badge",
          iconSource: "material",
          accentColor: "#0066FF",
          badge: directReportIds.size > 0 ? directReportIds.size : undefined,
          badgeVariant: "secondary",
        },
        {
          id: "workflow",
          label: language === "ar" ? "الاعتمادات والطلبات" : t.nav.workflow,
          iconName: "approval_delegation",
          iconSource: "material",
          accentColor: "#6366F1",
          badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
          badgeVariant: "destructive",
        },
        {
          id: "attendance",
          label: language === "ar" ? "حضور فريقي" : t.nav.attendance,
          iconName: "schedule",
          iconSource: "material",
          accentColor: "#0284C7",
          badge: lateAttendanceCount > 0 ? lateAttendanceCount : undefined,
          badgeVariant: "secondary",
        },
        {
          id: "leaves",
          label: language === "ar" ? "إجازات فريقي" : t.nav.leaves,
          iconName: "event_available",
          iconSource: "material",
          accentColor: "#0D9488",
        },
      ],
    },
    {
      groupTitle: language === "ar" ? "تطوير ومتابعة الفريق" : "Team Growth",
      items: [
        {
          id: "performance",
          label: language === "ar" ? "تقييم أداء فريقي" : t.nav.performance,
          iconName: "trending_up",
          iconSource: "material",
          accentColor: "#10B981",
        },
        {
          id: "onboarding",
          label: language === "ar" ? "المباشرة وفترة التجربة" : t.nav.onboarding,
          iconName: "assignment_turned_in",
          iconSource: "material",
          accentColor: "#0EA5E9",
        },
      ],
    },
    {
      groupTitle: language === "ar" ? "مساحتي الشخصية" : "My Personal ESS",
      items: [
        {
          id: "ess",
          label: t.nav.ess,
          iconName: "smartphone",
          iconSource: "material",
          accentColor: "#0284C7",
          badge: "ESS",
          badgeVariant: "default",
        },
        {
          id: "documents",
          label: language === "ar" ? "وثائقي وشهاداتي" : t.nav.documents,
          iconName: "folder_shared",
          iconSource: "material",
          accentColor: "#2563EB",
        },
      ],
    },
  ];

  const activeNavGroups =
    currentRole === "employee"
      ? employeeNavGroups
      : currentRole === "line_manager"
        ? managerNavGroups
        : navGroups;

  return (
    <aside
      className={`fixed inset-y-0 start-0 z-50 flex flex-col border-e border-border/80 bg-sidebar shadow-xl transition-all duration-300 select-none md:relative md:z-auto md:translate-x-0 md:shadow-none ${
        mobileOpen
          ? "translate-x-0"
          : direction === "rtl"
            ? "translate-x-full"
            : "-translate-x-full"
      } ${collapsed ? "w-20" : "w-72"}`}
    >
      {/* Brand Header (Google Material 3 Style) */}
      <div className="flex h-20 items-center justify-between px-5 border-b border-border/60">
        {!collapsed && (
          <div className="flex items-center gap-2 overflow-hidden py-1">
            <div className="bg-card rounded-2xl px-2.5 py-1.5 shadow-xs border border-border/80 flex items-center justify-center">
              <AppLogo mode="hr" height={32} />
            </div>
          </div>
        )}
        {collapsed && (
          <div className="mx-auto" title="Focus HRMS — إحدى منظومات مدار إكس ERP">
            <AppLogo variant="mark" />
          </div>
        )}

        <button
          onClick={onToggleCollapse}
          className="hidden h-7 w-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-xs hover:text-foreground hover:bg-muted md:flex transition-colors cursor-pointer"
        >
          {direction === "rtl" ? (
            collapsed ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
          ) : (
            collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />
          )}
        </button>

        {/* Mobile Close Button */}
        <button
          type="button"
          onClick={onMobileClose}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border/80 bg-card text-muted-foreground hover:text-foreground hover:bg-muted md:hidden transition-colors cursor-pointer shadow-xs"
          title="إغلاق القائمة"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation List with M3 Pill Indicators & Material Symbols */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5 custom-scrollbar">
        {activeNavGroups.map((group, gIdx) => {
          const isLeafActive = (leaf: NavItemConfig) => {
            const leafRoute = leaf.route || MODULE_ROUTE_MAP[leaf.id] || `/${leaf.id}`;
            const [leafPath, leafQuery] = leafRoute.split("?");
            const leafScreen = leafQuery ? new URLSearchParams(leafQuery).get("screen") : null;
            const leafLegacy = MODULE_ROUTE_MAP[leaf.id];
            if (leafScreen) {
              return (
                (activePath === leafPath && activeOperationsScreen === leafScreen) ||
                (Boolean(leafLegacy) &&
                  leafLegacy !== "/operations-hub" &&
                  (activePath === leafLegacy || activePath.startsWith(`${leafLegacy}/`)))
              );
            }
            return (
              activePath === leafPath ||
              (leafPath !== "/dashboard" && activePath.startsWith(`${leafPath}/`)) ||
              currentTab === leaf.id
            );
          };

          const visibleItems = group.items.filter((item) => {
            if (item.children && item.children.length > 0) {
              return item.children.some((sub) => shouldShowInSidebar(currentRole, sub.id));
            }
            return (
              (item.id === "my_team" && currentRole === "line_manager") ||
              shouldShowInSidebar(currentRole, item.id)
            );
          });
          if (visibleItems.length === 0) return null;
          return (
            <div key={gIdx} className="space-y-1">
              {!collapsed && (
                <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/70 mb-1.5">
                  {group.groupTitle}
                </p>
              )}
              {visibleItems.map((item) => {
                if (item.children && item.children.length > 0) {
                  const visibleChildren = item.children.filter((sub) =>
                    shouldShowInSidebar(currentRole, sub.id),
                  );
                  if (visibleChildren.length === 0) return null;
                  const isOpen = Boolean(openMenus[item.id]);
                  const hasActiveChild = visibleChildren.some(isLeafActive);
                  const firstChildRoute =
                    visibleChildren[0]?.route ||
                    MODULE_ROUTE_MAP[visibleChildren[0]!.id] ||
                    `/${visibleChildren[0]!.id}`;

                  return (
                    <div
                      key={item.id}
                      className="space-y-1"
                      data-testid={item.testId || `sidebar-dropdown-${item.id}`}
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => {
                          if (collapsed) {
                            if (onNavigate) onNavigate(firstChildRoute);
                            else if (onSelectTab) onSelectTab(visibleChildren[0]!.id);
                            onMobileClose?.();
                          } else {
                            toggleMenu(item.id);
                          }
                        }}
                        title={collapsed ? item.label : undefined}
                        className={`group relative flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-xs font-bold transition-all duration-200 cursor-pointer ${
                          hasActiveChild
                            ? "bg-gradient-to-r from-[#0066FF] to-[#00A3FF] text-white shadow-md shadow-blue-600/25"
                            : "text-foreground/80 hover:bg-muted/80 hover:text-foreground"
                        } ${collapsed ? "justify-center px-0 h-11 w-11 mx-auto" : ""}`}
                      >
                        <IconSymbol
                          name={item.iconName}
                          source={item.iconSource}
                          filled={hasActiveChild}
                          size={20}
                          className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                            hasActiveChild ? "text-white font-black drop-shadow-xs" : "group-hover:text-foreground"
                          }`}
                          style={!hasActiveChild && item.accentColor ? { color: item.accentColor } : undefined}
                        />
                        {!collapsed && <span className="flex-1 text-start truncate">{item.label}</span>}
                        {!collapsed && item.badge !== undefined && (
                          <Badge
                            variant={item.badgeVariant || "secondary"}
                            className={`h-5 px-2 text-[10px] font-black rounded-full shadow-xs ${
                              hasActiveChild
                                ? "bg-white/20 text-white border-white/30 backdrop-blur-xs"
                                : ""
                            }`}
                          >
                            {item.badge}
                          </Badge>
                        )}
                        {!collapsed && (
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                              isOpen ? "rotate-180" : ""
                            } ${hasActiveChild ? "text-white" : "text-muted-foreground"}`}
                          />
                        )}
                      </button>

                      {!collapsed && isOpen && (
                        <div
                          data-testid={`${item.testId || `sidebar-dropdown-${item.id}`}-menu`}
                          className="ms-4 ps-3 border-s border-border/70 space-y-0.5 py-1"
                        >
                          {visibleChildren.map((sub) => {
                            const subRoute = sub.route || MODULE_ROUTE_MAP[sub.id] || `/${sub.id}`;
                            const isSubActive = isLeafActive(sub);

                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => {
                                  if (onNavigate) {
                                    onNavigate(subRoute);
                                  } else if (onSelectTab) {
                                    onSelectTab(sub.id);
                                  }
                                  onMobileClose?.();
                                }}
                                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[11.5px] font-bold transition-colors cursor-pointer ${
                                  isSubActive
                                    ? "bg-primary/12 text-primary"
                                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                                }`}
                              >
                                <IconSymbol
                                  name={sub.iconName}
                                  source={sub.iconSource}
                                  filled={isSubActive}
                                  size={17}
                                  className="shrink-0"
                                  style={sub.accentColor ? { color: sub.accentColor } : undefined}
                                />
                                <span className="flex-1 text-start truncate">{sub.label}</span>
                                {sub.badge !== undefined && (
                                  <Badge
                                    variant={sub.badgeVariant || "secondary"}
                                    className="h-4.5 px-1.5 text-[9.5px] font-black rounded-full"
                                  >
                                    {sub.badge}
                                  </Badge>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                }

                const itemRoute = item.route || MODULE_ROUTE_MAP[item.id] || `/${item.id}`;
                const isActive = isLeafActive(item);

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (onNavigate) {
                        onNavigate(itemRoute);
                      } else if (onSelectTab) {
                        onSelectTab(item.id);
                      }
                      onMobileClose?.();
                    }}
                    title={collapsed ? item.label : undefined}
                    className={`group relative flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-xs font-bold transition-all duration-200 ${
                      isActive
                        ? "bg-gradient-to-r from-[#0066FF] to-[#00A3FF] text-white shadow-md shadow-blue-600/25 scale-[1.02]"
                        : "text-foreground/75 hover:bg-muted/80 hover:text-foreground"
                    } ${collapsed ? "justify-center px-0 h-11 w-11 mx-auto" : ""}`}
                  >
                    <IconSymbol
                      name={item.iconName}
                      source={item.iconSource}
                      filled={isActive}
                      size={20}
                      className={`shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                        isActive ? "text-white font-black drop-shadow-xs" : "group-hover:text-foreground"
                      }`}
                      style={!isActive && item.accentColor ? { color: item.accentColor } : undefined}
                    />
                    {!collapsed && <span className="flex-1 text-start truncate">{item.label}</span>}
                    {!collapsed && item.badge !== undefined && (
                      <Badge
                        variant={item.badgeVariant || "secondary"}
                        className={`h-5 px-2 text-[10px] font-black rounded-full shadow-xs ${
                          isActive
                            ? "bg-white/20 text-white border-white/30 backdrop-blur-xs"
                            : ""
                        }`}
                      >
                        {item.badge}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Footer Status Badge & Legal Notice */}
      {!collapsed && (
        <div className="border-t border-border/60 p-3 bg-muted/20">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
            <span className="font-bold flex items-center gap-1.5 text-foreground">
              <span className="h-2 w-2 rounded-full bg-[#00A3FF] animate-pulse" />
              Focus HRMS
            </span>
            <span className="font-mono bg-primary/10 text-primary font-bold px-2 py-0.5 rounded-full text-[10px]">
              v2026
            </span>
          </div>
          <div className="text-[9.5px] text-muted-foreground/80 text-start leading-tight">
            إحدى منظومات مدار إكس ERP (MadarX ERP) © {new Date().getFullYear()}
          </div>
        </div>
      )}
    </aside>
  );
};
