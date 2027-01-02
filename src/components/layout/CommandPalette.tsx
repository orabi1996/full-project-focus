import React, { useState, useEffect } from "react";
import { useApp } from "../../lib/context/AppContext";
import { getDefaultHrCartoonAvatar } from "../../lib/utils/hr-cartoon-avatars";
import { canAccessModule, shouldShowInSidebar } from "../../lib/auth/permissions";
import { MODULE_ROUTE_MAP } from "../../lib/router/legacy-hash";
import {
  Search,
  Users,
  CalendarDays,
  Clock,
  Wallet,
  Receipt,
  Award,
  Briefcase,
  Package,
  FileBarChart,
  Shield,
  Smartphone,
  Building2,
  FileText,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  Layers,
  Globe,
  Sparkles,
  SlidersHorizontal,
  Banknote,
  UserCheck,
  ArrowLeftRight,
  GraduationCap,
  Trophy,
  HeartHandshake,
  Scale,
  FileSpreadsheet,
} from "lucide-react";
import { Dialog, DialogContent } from "../ui/dialog";
import { Badge as CommandBadge } from "../ui/badge";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (routePath: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  onNavigate,
}) => {
  const { employees, currentRole, currentUser } = useApp();
  const [query, setQuery] = useState("");

  // Keyboard shortcut listener (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  const quickNav = [
    {
      id: "dashboard",
      labelAr: "لوحة المتابعة والمؤشرات الرئيسية",
      icon: FileBarChart,
      cat: "الرئيسية",
    },
    {
      id: "operations_hub",
      labelAr: "باقة العمليات التشغيلية الموحّدة (الإجازات، الأذونات، السلف، المساءلات، الاستبيانات والتعاميم، مسير الرواتب)",
      icon: Layers,
      cat: "باقة العمليات التشغيلية",
    },
    {
      id: "organization",
      labelAr: "الهيكل التنظيمي والمنشأة والفروع",
      icon: Building2,
      cat: "شؤون الموظفين",
    },
    {
      id: "employees",
      labelAr: "دليل وسجل الموظفين والملفات 360°",
      icon: Users,
      cat: "شؤون الموظفين",
    },
    {
      id: "documents",
      labelAr: "مستودع الوثائق والشهادات الرقمية",
      icon: FileText,
      cat: "شؤون الموظفين",
    },
    {
      id: "rbac",
      labelAr: "الصلاحيات والأدوار الأمنية (RBAC)",
      icon: ShieldCheck,
      cat: "الأمان والحوكمة",
    },
    {
      id: "workflow",
      labelAr: "سير الموافقات والاعتمادات الإدارية",
      icon: CheckCircle2,
      cat: "الوقت والدوام",
    },
    {
      id: "leaves",
      labelAr: "أرصدة الإجازات وتقديم طلب إجازة",
      icon: CalendarDays,
      cat: "الوقت والدوام",
    },
    {
      id: "attendance",
      labelAr: "لوحة الحضور والانصراف والبصمات GPS",
      icon: Clock,
      cat: "الوقت والدوام",
    },
    {
      id: "shifts",
      labelAr: "جدولة الدوامات ونوبات العمل المرنة",
      icon: Calendar,
      cat: "الوقت والدوام",
    },
    {
      id: "payroll",
      labelAr: "مسيرات الرواتب الشهرية وملفات حماية الأجور WPS",
      icon: Wallet,
      cat: "المالية والرواتب",
    },
    {
      id: "compensation",
      labelAr: "التعويضات والمزايا والمكافآت الشاملة",
      icon: Banknote,
      cat: "المالية والرواتب",
    },
    {
      id: "loans",
      labelAr: "السلف الشهرية ومخالصة نهاية الخدمة EOSB",
      icon: Wallet,
      cat: "المالية والرواتب",
    },
    {
      id: "expenses",
      labelAr: "إدارة النفقات ورفع فواتير المصروفات",
      icon: Receipt,
      cat: "المالية والرواتب",
    },
    {
      id: "ats",
      labelAr: "التوظيف وتتبع المرشحين (Kanban Pipeline)",
      icon: Briefcase,
      cat: "استقطاب المواهب",
    },
    {
      id: "onboarding",
      labelAr: "التهيئة وفترة التجربة للموظفين الجدد",
      icon: UserCheck,
      cat: "المواهب وتطوير الأداء",
    },
    {
      id: "movements",
      labelAr: "تنقلات الموظفين والترقيات والتغييرات الوظيفية",
      icon: ArrowLeftRight,
      cat: "المواهب وتطوير الأداء",
    },
    {
      id: "performance",
      labelAr: "تقييمات الأداء ودورات 360° Review",
      icon: Award,
      cat: "استقطاب المواهب",
    },
    {
      id: "workforce",
      labelAr: "تخطيط القوى العاملة والميزانيات التقديرية",
      icon: Layers,
      cat: "استقطاب المواهب",
    },
    {
      id: "learning",
      labelAr: "التدريب والمهارات والشهادات المهنية",
      icon: GraduationCap,
      cat: "المواهب وتطوير الأداء",
    },
    {
      id: "talent",
      labelAr: "المواهب والتعاقب الوظيفي والتنقل الداخلي",
      icon: Trophy,
      cat: "المواهب وتطوير الأداء",
    },
    {
      id: "engagement",
      labelAr: "الارتباط المؤسسي واستطلاعات النبض والتقدير",
      icon: HeartHandshake,
      cat: "المواهب وتطوير الأداء",
    },
    {
      id: "assets",
      labelAr: "سجل العهد والأجهزة وسياسات الشركة",
      icon: Package,
      cat: "البيئة المؤسسية",
    },
    {
      id: "reports",
      labelAr: "كتالوج التقارير ومولد الاستعلامات المخصص",
      icon: FileBarChart,
      cat: "التقارير والإحصائيات",
    },
    {
      id: "integrations",
      labelAr: "مركز القيود المحاسبية وتكاملات ERP",
      icon: Shield,
      cat: "التكامل والأمان",
    },
    {
      id: "audit",
      labelAr: "سجل تدقيق العمليات والمصادقة الأمنية",
      icon: ShieldCheck,
      cat: "الأمان والحوكمة",
    },
    {
      id: "employee-relations",
      labelAr: "علاقات الموظفين والقضايا والتحقيقات",
      icon: Scale,
      cat: "البيئة المؤسسية والحوكمة",
    },
    {
      id: "ess",
      labelAr: "بوابة الخدمة الذاتية للموظف (ESS)",
      icon: Smartphone,
      cat: "الخدمة الذاتية",
    },
    {
      id: "country-packs",
      labelAr: "حزم الدول والامتثال القانوني والتأمينات وWPS (7 دول)",
      icon: Globe,
      cat: "البيئة المؤسسية والحوكمة",
    },
    {
      id: "ai-copilot",
      labelAr: "مساعد Focus HRMS الذكي للعمليات والموارد البشرية",
      icon: Sparkles,
      cat: "الذكاء الاصطناعي",
    },
    {
      id: "data-update",
      labelAr: "استيراد / رفع البيانات عن طريق شيت إكسيل (تحديث البيانات)",
      icon: FileSpreadsheet,
      cat: "تحديث البيانات",
    },
    {
      id: "regulations_setup",
      labelAr: "تهيئة اللوائح (التهيئة التلقائية بقانون العمل، الاستحقاقات، الاستقطاعات والتأمينات GOSI، العمولات البنكية، الإجازات، جداول الدوام، السلف، المصروفات، العهد والوثائق، التهيئة وفترة التجربة، الموافقات)",
      icon: SlidersHorizontal,
      cat: "تهيئة اللوائح",
    },
    {
      id: "basic_data_setup",
      labelAr: "إعدادات النظام — تهيئة البيانات الأساسية",
      icon: SlidersHorizontal,
      cat: "إعدادات النظام",
    },
    {
      id: "setup",
      labelAr: "سياسات وحدات النظام",
      icon: SlidersHorizontal,
      cat: "إعدادات النظام",
    },
  ];

  const normalizedQuery = query.trim().toLowerCase();
  const employeeWorkflowShortcuts =
    currentRole === "employee"
      ? [
          {
            id: "workflow_leave",
            route: "/workflows?tab=leaves",
            labelAr: "طلب إجازة وأرصدة الإجازات (داخل الطلبات والاعتمادات)",
            icon: CalendarDays,
            cat: "الطلبات والاعتمادات",
          },
          {
            id: "workflow_loan",
            route: "/workflows?tab=loans",
            labelAr: "طلب سلفة ومتابعة الأقساط (داخل الطلبات والاعتمادات)",
            icon: Wallet,
            cat: "الطلبات والاعتمادات",
          },
          {
            id: "workflow_dependents",
            route: "/workflows?requestType=dependents_request",
            labelAr: "طلب مرافقين وتأشيرات وإقامات (داخل الطلبات والاعتمادات)",
            icon: Users,
            cat: "الطلبات والاعتمادات",
          },
          {
            id: "workflow_aid",
            route: "/workflows?requestType=aid_allowance",
            labelAr: "طلب إعانات وبدلات استثنائية (داخل الطلبات والاعتمادات)",
            icon: Banknote,
            cat: "الطلبات والاعتمادات",
          },
        ]
      : [];

  const filteredNav = [
    ...quickNav
      .filter((item) => shouldShowInSidebar(currentRole, item.id))
      .map((item) => ({ ...item, route: MODULE_ROUTE_MAP[item.id] || `/${item.id}` })),
    ...employeeWorkflowShortcuts,
  ].filter(
    (item) =>
      !normalizedQuery ||
      item.labelAr.toLowerCase().includes(normalizedQuery) ||
      item.cat.toLowerCase().includes(normalizedQuery) ||
      item.id.toLowerCase().includes(normalizedQuery),
  );

  const canSearchAllEmployees = canAccessModule(currentRole, "employees");
  const canSearchTeamEmployees = currentRole === "line_manager";
  const canSeeSalaryPreview = canAccessModule(currentRole, "payroll");
  const searchableEmployees = canSearchAllEmployees
    ? employees
    : canSearchTeamEmployees && currentUser?.id
      ? employees.filter((emp) => emp.managerId === currentUser.id)
      : [];
  const filteredEmployees = searchableEmployees.filter(
    (emp) =>
      emp.firstNameAr.includes(query) ||
      emp.lastNameAr.includes(query) ||
      emp.employeeNo.toLowerCase().includes(query.toLowerCase()) ||
      emp.jobTitleAr.includes(query),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden border-2 shadow-2xl">
        {/* Search Input */}
        <div className="flex items-center border-b ps-3.5 pe-12 bg-muted/20">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <input
            type="text"
            placeholder={
              currentRole === "employee"
                ? "ابحث عن خدمة، طلب إجازة أو سلفة، أو شاشة..."
                : currentRole === "line_manager"
                  ? "ابحث عن عضو في فريقك، صندوق الاعتمادات، أو شاشة..."
                  : "ابحث عن موظف، شاشة، مسير رواتب، أو إجراء سريع..."
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-12 w-full bg-transparent px-3 text-xs focus:outline-none placeholder:text-muted-foreground"
            autoFocus
          />
          <kbd className="hidden sm:inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground border">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="max-h-80 overflow-y-auto p-2 space-y-3 text-xs">
          {/* Navigation Items */}
          {filteredNav.length > 0 && (
            <div className="space-y-1">
              <span className="px-2 text-[10px] font-bold uppercase text-muted-foreground">
                الشاشات والوحدات الوظيفية
              </span>
              {filteredNav.map((item) => {
                const Icon = item.icon;
                const targetPath = item.route;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onNavigate(targetPath);
                      onOpenChange(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 hover:bg-primary/10 hover:text-primary transition-colors text-start cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-muted-foreground" />
                      <span className="font-semibold text-foreground">{item.labelAr}</span>
                    </div>
                    <CommandBadge variant="outline" className="text-[10px] opacity-70">
                      {item.cat}
                    </CommandBadge>
                  </button>
                );
              })}
            </div>
          )}

          {/* Employee Matches */}
          {query.length > 0 && filteredEmployees.length > 0 && (
            <div className="space-y-1 border-t pt-2">
              <span className="px-2 text-[10px] font-bold uppercase text-muted-foreground">
                سجل الموظفين المتطابقين ({filteredEmployees.length})
              </span>
              {filteredEmployees.map((emp) => (
                <button
                  key={emp.id}
                  onClick={() => {
                    onNavigate(`/employees/${emp.id}`);
                    onOpenChange(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 hover:bg-primary/10 transition-colors text-start cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <img
                      src={
                        emp.avatarUrl ||
                        getDefaultHrCartoonAvatar(emp.gender, emp.id)
                      }
                      alt={emp.firstNameAr}
                      className="h-6 w-6 rounded-full border object-cover"
                    />
                    <div>
                      <span className="font-bold text-foreground">
                        {emp.firstNameAr} {emp.lastNameAr}
                      </span>
                      <span className="text-[10px] text-muted-foreground ms-2 font-mono">
                        ({emp.employeeNo}) • {emp.jobTitleAr}
                      </span>
                    </div>
                  </div>
                  {canSeeSalaryPreview ? (
                    <span className="text-[10px] font-bold text-primary">
                      {emp.totalSalary.toLocaleString()} ر.س
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-muted-foreground">
                      عضو فريقك
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {filteredNav.length === 0 && filteredEmployees.length === 0 && (
            <div className="py-8 text-center text-muted-foreground text-xs">
              لم يتم العثور على نتائج مطابقة لـ "{query}"
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
