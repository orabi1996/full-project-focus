import React, { useEffect, useState } from "react";
import {
  AtSign,
  Bell,
  Building2,
  Clock,
  Eye,
  EyeOff,
  FileSignature,
  FileText,
  FolderOpen,
  HelpCircle,
  Hourglass,
  Landmark,
  Mail,
  Menu,
  MoreHorizontal,
  Save,
  Smartphone,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import {
  GENERAL_PROGRAM_TABS,
  type AttendanceInquiryRuleConfig,
  type GeneralProgramSettings,
  type GeneralProgramTabId,
  type NotificationAudienceGroup,
} from "../../lib/domains/setup/basic-data-setup-store";

interface GeneralProgramSettingsPanelProps {
  value: GeneralProgramSettings;
  onSave: (next: GeneralProgramSettings) => void;
  canManage: boolean;
}

const TAB_ICONS: Record<GeneralProgramTabId, React.ComponentType<{ className?: string }>> = {
  email_config: Mail,
  email_creation: AtSign,
  employee_screen: User,
  attendance_inquiries: HelpCircle,
  other_rules: MoreHorizontal,
  notifications: Bell,
  program_paths: FolderOpen,
  bank_setup: Landmark,
  requests_settings: FileText,
};

const EMPLOYEE_SCREEN_FIELDS: Array<{
  key: keyof GeneralProgramSettings["employeeScreen"];
  labelAr: string;
}> = [
  { key: "requireEnglishName", labelAr: "اسم الموظف بالانجليزية حقل الزامي" },
  { key: "requireMainDepartment", labelAr: "القسم الرئيسي حقل الزامي" },
  { key: "requireSector", labelAr: "القطاع حقل الزامي" },
  { key: "requireTrack", labelAr: "المسار" },
  { key: "requireDirectManager", labelAr: "اضافة المدير المباشر للموظف" },
  { key: "requireJobTitle", labelAr: "المسمى الوظيفى الزامى" },
  { key: "requireMobile", labelAr: "رقم الجوال" },
  { key: "requireHomeCountryAddress", labelAr: "العنوان في البلد الاصل" },
  { key: "requireCurrentAddress", labelAr: "العنوان الحالى" },
  { key: "requireBuildingNumber", labelAr: "رقم المبني" },
  { key: "requirePostalCode", labelAr: "الرقم البريدي" },
  { key: "requireAdditionalNumber", labelAr: "الرقم الاضافي" },
  { key: "requireDistrict", labelAr: "الحي" },
];

const OTHER_RULE_CHECKBOXES: Array<{
  key: keyof Pick<
    GeneralProgramSettings["otherRules"],
    | "linkGeneralAccounts"
    | "defaultBranches"
    | "defaultMonthsAndYears"
    | "addInsuredSalaryToReports"
    | "addHousingAllowanceToBasic"
    | "calcUnpaidLeaveByFiscalCalendar"
    | "calcBiometricDeductionByMonthEnd"
    | "linkVisaRequestsWithLeave"
    | "calcEosbAnnual360Days"
    | "showPayrollReportWithAltBasicSalary"
  >;
  labelAr: string;
}> = [
  { key: "linkGeneralAccounts", labelAr: "الربط مع الحسابات العامة" },
  { key: "defaultBranches", labelAr: "افتراضي الفروع" },
  { key: "defaultMonthsAndYears", labelAr: "افتراضي الشهور والسنوات" },
  { key: "addInsuredSalaryToReports", labelAr: "اضافة الراتب التأميني للتقارير" },
  { key: "addHousingAllowanceToBasic", labelAr: "اضافة بدل السكن للراتب الأساسي" },
  {
    key: "calcUnpaidLeaveByFiscalCalendar",
    labelAr: "احتساب الاجازة بدون راتب طبقا لتعبئة السنوات والشهور",
  },
  {
    key: "calcBiometricDeductionByMonthEnd",
    labelAr: "احتساب خصم البصمة حسب اخر يوم في الشهر",
  },
  { key: "linkVisaRequestsWithLeave", labelAr: "ربط طلبات التأشيرات بالاجازة" },
  { key: "calcEosbAnnual360Days", labelAr: "احتساب مكافأة نهاية الخدمة سنويا 360 يوم" },
  {
    key: "showPayrollReportWithAltBasicSalary",
    labelAr: "عرض تقرير مسير الرواتب باختلاف احتساب الراتب الافتراضي",
  },
];

const INQUIRY_ROWS: Array<{
  key:
    | "morningLate"
    | "morningEarlyLeave"
    | "autoAbsence"
    | "missingPunch"
    | "eveningLate"
    | "eveningEarlyLeave";
  labelAr: string;
}> = [
  { key: "morningLate", labelAr: "ارسال تأخير صباحى ألى من البصمة" },
  { key: "morningEarlyLeave", labelAr: "ارسال انصراف صباحى مبكر من البصمة" },
  { key: "autoAbsence", labelAr: "إرسال مسالة الغياب ألياً" },
  { key: "missingPunch", labelAr: "إرسال مساءلة عدم تسجيل احد البصمات ألياً" },
  { key: "eveningLate", labelAr: "ارسال تأخير مسائى ألى من البصمة" },
  { key: "eveningEarlyLeave", labelAr: "ارسال انصراف مسائى مبكر من البصمة" },
];

const AUDIENCE_ROLE_OPTIONS = [
  "",
  "مدير النظام (System Admin)",
  "مدير الموارد البشرية",
  "المدير المباشر",
  "مشرف شؤون الموظفين",
  "مسؤول الفرع",
  "إدارة الرواتب والمالية",
];

export const GeneralProgramSettingsPanel: React.FC<GeneralProgramSettingsPanelProps> = ({
  value,
  onSave,
  canManage,
}) => {
  const [activeTab, setActiveTab] = useState<GeneralProgramTabId>("email_config");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showSmtpPassword, setShowSmtpPassword] = useState(false);
  const [draft, setDraft] = useState<GeneralProgramSettings>(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleSave = () => {
    if (!canManage) {
      toast.error("ليس لديك صلاحية حفظ التهيئة العامة للبرنامج");
      return;
    }
    onSave({ ...draft, updatedAt: new Date().toISOString() });
    toast.success("تم حفظ إعدادات التهيئة العامة للبرنامج بنجاح");
  };

  const updateInquiryRow = (
    key:
      | "morningLate"
      | "morningEarlyLeave"
      | "autoAbsence"
      | "missingPunch"
      | "eveningLate"
      | "eveningEarlyLeave",
    patch: Partial<AttendanceInquiryRuleConfig>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      attendanceInquiries: {
        ...prev.attendanceInquiries,
        [key]: { ...prev.attendanceInquiries[key], ...patch },
      },
    }));
  };

  const renderAudienceGrid = (
    audience: NotificationAudienceGroup,
    onChange: (patch: Partial<NotificationAudienceGroup>) => void,
  ) => (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
      {(
        [
          { key: "deptConcerned", label: "المعنيون بالإشعارات في القسم" },
          { key: "deptRecipients", label: "مستلمو الإشعارات في القسم" },
          { key: "branchConcerned", label: "المعنيون بالإشعارات في الفرع" },
          { key: "branchRecipients", label: "مستلمو الإشعارات في الفرع" },
        ] as const
      ).map((item) => (
        <div key={item.key} className="space-y-1">
          <label className="block text-[11px] font-bold text-foreground/85">{item.label}</label>
          <select
            disabled={!canManage}
            value={audience[item.key]}
            onChange={(e) => onChange({ [item.key]: e.target.value })}
            className="w-full h-9 rounded-lg border border-border bg-background px-2.5 text-xs"
          >
            {AUDIENCE_ROLE_OPTIONS.map((opt) => (
              <option key={opt || "empty"} value={opt}>
                {opt || "اختر ..."}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );

  return (
    <div
      data-testid="general-program-settings-panel"
      className="space-y-4"
      dir="rtl"
    >
      <div
        className={`grid grid-cols-1 gap-4 items-start ${
          sidebarCollapsed
            ? "lg:grid-cols-[64px_minmax(0,1fr)]"
            : "lg:grid-cols-[240px_minmax(0,1fr)]"
        }`}
      >
        {/* Right-Hand 9-Tab Vertical Menu Matching Reference Layout */}
        <aside
          data-testid="general-program-subnav"
          className="rounded-2xl border border-border/80 bg-card p-2.5 shadow-2xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 border-b border-border/60">
            {!sidebarCollapsed && (
              <span className="text-xs font-black text-foreground truncate">
                التهيئة العامة للبرنامج
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? "توسيع القائمة" : "طي القائمة"}
              className="h-7 w-7 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1 pt-0.5">
            {GENERAL_PROGRAM_TABS.map((tab) => {
              const Icon = TAB_ICONS[tab.id];
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`general-tab-${tab.id}`}
                  title={tab.titleAr}
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer text-start ${
                    isActive
                      ? "bg-[#1574b8] text-white shadow-xs"
                      : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
                  } ${sidebarCollapsed ? "justify-center px-0" : ""}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? "text-white" : "text-[#1574b8]"}`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{tab.titleAr}</span>}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Left-Hand Active Form Card + Centered Green Save Button */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs space-y-5 min-w-0">
          {/* ============== 1. تهيئة البريد الالكتروني ============== */}
          {activeTab === "email_config" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-4 shadow-2xs">
                <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                  <AtSign className="h-4 w-4 text-[#1574b8]" />
                  تهيئة البريد الالكتروني
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">الهوست</label>
                    <div className="relative">
                      <input
                        type="text"
                        dir="ltr"
                        disabled={!canManage}
                        value={draft.emailConfig.host}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            emailConfig: { ...draft.emailConfig, host: e.target.value },
                          })
                        }
                        placeholder="smtp.gmail.com"
                        className="w-full h-10 rounded-lg border border-border bg-background px-3 pe-8 font-mono text-xs"
                      />
                      {canManage && draft.emailConfig.host && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              emailConfig: { ...draft.emailConfig, host: "" },
                            })
                          }
                          className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label="مسح الهوست"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">المنفذ</label>
                    <input
                      type="number"
                      dir="ltr"
                      disabled={!canManage}
                      value={draft.emailConfig.port}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          emailConfig: {
                            ...draft.emailConfig,
                            port: Number(e.target.value) || 587,
                          },
                        })
                      }
                      className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 shadow-2xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">البريد الالكتروني</label>
                    <div className="relative">
                      <input
                        type="email"
                        dir="ltr"
                        disabled={!canManage}
                        value={draft.emailConfig.email}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            emailConfig: { ...draft.emailConfig, email: e.target.value },
                          })
                        }
                        placeholder="hr@company.com"
                        className="w-full h-10 rounded-lg border border-border bg-background px-3 pe-8 font-mono text-xs"
                      />
                      {canManage && draft.emailConfig.email && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              emailConfig: { ...draft.emailConfig, email: "" },
                            })
                          }
                          className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label="مسح البريد"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-foreground/90">كلمة المرور</label>
                    <div className="relative">
                      <input
                        type={showSmtpPassword ? "text" : "password"}
                        dir="ltr"
                        disabled={!canManage}
                        value={draft.emailConfig.password}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            emailConfig: { ...draft.emailConfig, password: e.target.value },
                          })
                        }
                        placeholder="••••••••••••••••"
                        className="w-full h-10 rounded-lg border border-border bg-background px-3 ps-9 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmtpPassword((s) => !s)}
                        className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        aria-label={showSmtpPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                      >
                        {showSmtpPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============== 2. اعدادات أنشاء الأيميلات ============== */}
          {activeTab === "email_creation" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-4 shadow-2xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <User className="h-4 w-4 text-[#1574b8]" />
                اعدادات أنشاء الأيميلات
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">البريد الالكتروني</label>
                  <input
                    type="email"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.emailCreation.email}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        emailCreation: { ...draft.emailCreation, email: e.target.value },
                      })
                    }
                    placeholder="admin@company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">Mail Server</label>
                  <input
                    type="text"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.emailCreation.mailServer}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        emailCreation: { ...draft.emailCreation, mailServer: e.target.value },
                      })
                    }
                    placeholder="mail.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ============== 3. اعدادات شاشة الموظف ============== */}
          {activeTab === "employee_screen" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-4 shadow-2xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <User className="h-4 w-4 text-[#1574b8]" />
                اعدادات شاشة الموظف (الحقول الإلزامية)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                {EMPLOYEE_SCREEN_FIELDS.map((field) => (
                  <label
                    key={field.key}
                    className="flex flex-col gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer hover:border-primary/40 transition-colors"
                  >
                    <span className="font-bold text-foreground/90">{field.labelAr}</span>
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.employeeScreen[field.key]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          employeeScreen: {
                            ...draft.employeeScreen,
                            [field.key]: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8] rounded"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* ============== 4. اعدادات المسائلات للحضور والانصراف ============== */}
          {activeTab === "attendance_inquiries" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-5 shadow-2xs text-xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[#1574b8]" />
                اعدادات المسائلات للحضور والانصراف
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block font-bold">System Admin</label>
                  <select
                    disabled={!canManage}
                    value={draft.attendanceInquiries.systemAdminUser}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        attendanceInquiries: {
                          ...draft.attendanceInquiries,
                          systemAdminUser: e.target.value,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 text-xs"
                  >
                    <option value="System Admin">System Admin</option>
                    <option value="HR Manager">مدير الموارد البشرية</option>
                    <option value="Attendance Officer">مسؤول الحضور والانصراف</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">اغلاق المساءله اليا بعد (ساعة)</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    disabled={!canManage}
                    value={draft.attendanceInquiries.autoCloseAfterHours}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        attendanceInquiries: {
                          ...draft.attendanceInquiries,
                          autoCloseAfterHours: Number(e.target.value) || 72,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {INQUIRY_ROWS.map((row) => {
                  const cfg = draft.attendanceInquiries[row.key];
                  return (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 lg:grid-cols-[260px_220px_minmax(0,1fr)] gap-3 items-center"
                    >
                      <label className="flex items-center gap-2.5 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={cfg.enabled}
                          onChange={(e) => updateInquiryRow(row.key, { enabled: e.target.checked })}
                          className="h-4 w-4 accent-[#1574b8]"
                        />
                        <span>{row.labelAr}</span>
                      </label>
                      <input
                        type="text"
                        disabled={!canManage || !cfg.enabled}
                        value={cfg.templateLabel}
                        onChange={(e) =>
                          updateInquiryRow(row.key, { templateLabel: e.target.value })
                        }
                        className="h-9 rounded-lg border border-border bg-muted/40 px-3 text-xs disabled:opacity-60"
                      />
                      <div className="relative">
                        <input
                          type="text"
                          disabled={!canManage || !cfg.enabled}
                          value={cfg.messageText}
                          onChange={(e) =>
                            updateInquiryRow(row.key, { messageText: e.target.value })
                          }
                          placeholder="نص رسالة المساءلة الآلية..."
                          className="w-full h-9 rounded-lg border border-border bg-background px-3 pe-8 text-xs disabled:opacity-60"
                        />
                        {canManage && cfg.enabled && cfg.messageText && (
                          <button
                            type="button"
                            onClick={() => updateInquiryRow(row.key, { messageText: "" })}
                            className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            aria-label="مسح النص"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 pt-2">
                <label className="block font-bold">التوقيع</label>
                <textarea
                  rows={4}
                  maxLength={8000}
                  disabled={!canManage}
                  value={draft.attendanceInquiries.emailSignature}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      attendanceInquiries: {
                        ...draft.attendanceInquiries,
                        emailSignature: e.target.value,
                      },
                    })
                  }
                  placeholder="أدخل التوقيع الرسمي للرسائل الإلكترونية..."
                  className="w-full rounded-xl border border-border bg-background p-3 text-xs leading-relaxed"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    يظهر أسفل نص المساءلة في البريد الإلكتروني فقط. يمكن كتابة نص عادي أو HTML، والروابط والصور يجب أن تبدأ بـ https://
                  </span>
                  <span className="font-mono">
                    {draft.attendanceInquiries.emailSignature.length} / 8000
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ============== 5. اخرى ============== */}
          {activeTab === "other_rules" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-5 shadow-2xs text-xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <MoreHorizontal className="h-4 w-4 text-[#1574b8]" />
                اخرى
              </h3>

              {/* 10 Checkboxes in 5-column responsive grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {OTHER_RULE_CHECKBOXES.map((item) => (
                  <label
                    key={item.key}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer hover:border-primary/40"
                  >
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.otherRules[item.key]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          otherRules: { ...draft.otherRules, [item.key]: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span className="font-bold leading-snug text-foreground/90">
                      {item.labelAr}
                    </span>
                  </label>
                ))}
              </div>

              {/* Numeric & Select Rules matching screenshot rows */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                <div className="space-y-1">
                  <label className="font-bold">الحد الاعلى للخصم</label>
                  <input
                    type="number"
                    disabled={!canManage}
                    value={draft.otherRules.maxDeductionDays}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          maxDeductionDays: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold">الحد الادنى من الايام لنزول الراتب</label>
                  <input
                    type="number"
                    disabled={!canManage}
                    value={draft.otherRules.minDaysForSalary}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          minDaysForSalary: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold">قيمة استحقاق الموارد</label>
                  <input
                    type="number"
                    disabled={!canManage}
                    value={draft.otherRules.resourceEntitlementValue}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          resourceEntitlementValue: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold">استقطاعات العمولات البنكية</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.bankCommissionDeductionType}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          bankCommissionDeductionType: e.target.value,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="العمولات البنكية">العمولات البنكية</option>
                    <option value="رسوم التحويل">رسوم التحويل</option>
                    <option value="بدون استقطاع">بدون استقطاع</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold">مواطن</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.citizenNationality}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: { ...draft.otherRules, citizenNationality: e.target.value },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="سعودي">سعودي</option>
                    <option value="مصري">مصري</option>
                    <option value="إماراتي">إماراتي</option>
                    <option value="قطري">قطري</option>
                    <option value="كويتي">كويتي</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold">استحقاق الموارد</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.resourceEntitlementType}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          resourceEntitlementType: e.target.value,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="راتب أساسي">راتب أساسي</option>
                    <option value="إجمالي الراتب">إجمالي الراتب</option>
                    <option value="الأساسي + السكن">الأساسي + السكن</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold">استقطاعات التأمينات</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.gosiDeductionType}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: { ...draft.otherRules, gosiDeductionType: e.target.value },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="تأمينات اجتماعية">تأمينات اجتماعية</option>
                    <option value="تأمينات + ساند">تأمينات + ساند</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold">عدد أيام الاجازة السنوية طلبات التأشيرات</label>
                  <input
                    type="number"
                    disabled={!canManage}
                    value={draft.otherRules.visaAnnualLeaveDays}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          visaAnnualLeaveDays: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold">عدد أيام الغرامة السنوية طلبات التأشيرات</label>
                  <input
                    type="number"
                    disabled={!canManage}
                    value={draft.otherRules.visaAnnualPenaltyDays}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          visaAnnualPenaltyDays: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold">حساب الفرعي للتأشيرات</label>
                  <input
                    type="text"
                    disabled={!canManage}
                    value={draft.otherRules.visaSubAccount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: { ...draft.otherRules, visaSubAccount: e.target.value },
                      })
                    }
                    placeholder="اختر أو أدخل الحساب الفرعي..."
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold">احتساب تأخيرات البصمة</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.biometricLateCalcMethod}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          biometricLateCalcMethod: e.target.value as "daily" | "monthly" | "hourly",
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="daily">يومي</option>
                    <option value="monthly">شهري (تجميعي)</option>
                    <option value="hourly">بالساعات</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold">احتساب انصراف مبكر البصمة</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.biometricEarlyLeaveCalcMethod}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          biometricEarlyLeaveCalcMethod: e.target.value as
                            | "daily"
                            | "monthly"
                            | "hourly",
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="daily">يومي</option>
                    <option value="monthly">شهري (تجميعي)</option>
                    <option value="hourly">بالساعات</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold">ترحيل الاجازات</label>
                  <select
                    disabled={!canManage}
                    value={draft.otherRules.leaveCarryoverMode}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        otherRules: {
                          ...draft.otherRules,
                          leaveCarryoverMode: e.target.value as "manual" | "auto",
                        },
                      })
                    }
                    className="w-full h-9 rounded-lg border border-border bg-background px-3"
                  >
                    <option value="manual">يدوي</option>
                    <option value="auto">آلي</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ============== 6. الاشعارات ============== */}
          {activeTab === "notifications" && (
            <div className="space-y-4 text-xs">
              {/* General + Mobile + Task Delay */}
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#1574b8]" />
                    الاشعارات
                  </h3>
                  <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.enableNotificationsSystem}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            enableNotificationsSystem: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>تفعيل نظام الاشعارات</span>
                  </label>
                </div>

                {/* Mobile Notifications */}
                <div className="pt-2 border-t border-border/60 space-y-2.5">
                  <div className="font-black text-foreground flex items-center gap-1.5">
                    <Smartphone className="h-4 w-4 text-[#1574b8]" />
                    إشعارات الموبايل
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="font-bold">مدة فحص الإشعارات الجديدة (ثانية)</label>
                      <input
                        type="number"
                        min={5}
                        max={300}
                        disabled={!canManage}
                        value={draft.notifications.mobileCheckIntervalSeconds}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            notifications: {
                              ...draft.notifications,
                              mobileCheckIntervalSeconds: Number(e.target.value) || 15,
                            },
                          })
                        }
                        className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        كل كام ثانية يتم إرسال الإشعارات الجديدة للموبايل. من 5 إلى 300، والافتراضي 15.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold">أقصى عمر للإشعار عند التأخير (دقيقة)</label>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        disabled={!canManage}
                        value={draft.notifications.mobileMaxDelayMinutes}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            notifications: {
                              ...draft.notifications,
                              mobileMaxDelayMinutes: Number(e.target.value) || 10,
                            },
                          })
                        }
                        className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                      />
                      <p className="text-[10px] text-muted-foreground">
                        لو توقف السيرفر أكثر من هذه المدة، لا ترسل الإشعارات المتأخرة للموبايل. من 1 إلى 1440، والافتراضي 10.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Task Delay Notification */}
                <div className="pt-2 border-t border-border/60 space-y-2.5">
                  <div className="font-black text-foreground flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#1574b8]" />
                    إعدادات إشعار تأخر المهام
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                    <label className="flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManage}
                        checked={draft.notifications.enableTaskDelayNotification}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            notifications: {
                              ...draft.notifications,
                              enableTaskDelayNotification: e.target.checked,
                            },
                          })
                        }
                        className="h-4 w-4 accent-[#1574b8]"
                      />
                      <span>تفعيل إشعار تأخر المهام</span>
                    </label>
                    <div className="space-y-1">
                      <label className="font-bold">وقت إرسال إشعار تأخر المهام</label>
                      <input
                        type="time"
                        disabled={!canManage}
                        value={draft.notifications.taskDelayNotificationTime}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            notifications: {
                              ...draft.notifications,
                              taskDelayNotificationTime: e.target.value,
                            },
                          })
                        }
                        className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Probation End */}
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 space-y-3">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <Hourglass className="h-4 w-4 text-[#1574b8]" />
                  إشعار نهاية فترة التجربة
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.probationEnd.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            probationEnd: {
                              ...draft.notifications.probationEnd,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>تفعيل اشعار انتهاء فترة التجربة</span>
                  </label>
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.probationEnd.notifyEmployee}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            probationEnd: {
                              ...draft.notifications.probationEnd,
                              notifyEmployee: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>إشعار الموظف</span>
                  </label>
                  <div className="space-y-1">
                    <label className="font-bold">المدة القصوى لانتهاء الإشعارات (أيام)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.probationEnd.maxNotificationExpiryDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            probationEnd: {
                              ...draft.notifications.probationEnd,
                              maxNotificationExpiryDays: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                </div>
                {renderAudienceGrid(draft.notifications.probationEnd.audience, (patch) =>
                  setDraft({
                    ...draft,
                    notifications: {
                      ...draft.notifications,
                      probationEnd: {
                        ...draft.notifications.probationEnd,
                        audience: { ...draft.notifications.probationEnd.audience, ...patch },
                      },
                    },
                  }),
                )}
              </div>

              {/* Employee Documents */}
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 space-y-3">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-[#1574b8]" />
                  إشعارات مستندات الموظفين
                </div>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.employeeDocuments.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeDocuments: {
                              ...draft.notifications.employeeDocuments,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>تفعيل إشعارات مستندات الموظفين</span>
                  </label>
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.employeeDocuments.notifyOwner}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeDocuments: {
                              ...draft.notifications.employeeDocuments,
                              notifyOwner: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>إشعار مالك المستند</span>
                  </label>
                  <div className="space-y-1">
                    <label className="font-bold">انواع المستندات</label>
                    <input
                      type="text"
                      disabled={!canManage}
                      value={draft.notifications.employeeDocuments.documentTypes}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeDocuments: {
                              ...draft.notifications.employeeDocuments,
                              documentTypes: e.target.value,
                            },
                          },
                        })
                      }
                      placeholder="الإقامة، الجواز، التأمين..."
                      className="w-full h-9 rounded-lg border border-border bg-background px-3"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold">المدة القصوى لانتهاء الإشعارات</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.employeeDocuments.maxNotificationExpiryDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeDocuments: {
                              ...draft.notifications.employeeDocuments,
                              maxNotificationExpiryDays: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                </div>
                {renderAudienceGrid(draft.notifications.employeeDocuments.audience, (patch) =>
                  setDraft({
                    ...draft,
                    notifications: {
                      ...draft.notifications,
                      employeeDocuments: {
                        ...draft.notifications.employeeDocuments,
                        audience: { ...draft.notifications.employeeDocuments.audience, ...patch },
                      },
                    },
                  }),
                )}
              </div>

              {/* Employee Contracts */}
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 space-y-3">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <FileSignature className="h-4 w-4 text-[#1574b8]" />
                  إشعارات عقود الموظفين
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-center">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.employeeContracts.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeContracts: {
                              ...draft.notifications.employeeContracts,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>تفعيل إشعارات عقود الموظفين</span>
                  </label>
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.employeeContracts.notifyOwner}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeContracts: {
                              ...draft.notifications.employeeContracts,
                              notifyOwner: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>إشعار مالك العقد</span>
                  </label>
                  <div className="space-y-1">
                    <label className="font-bold">مدة الإشعار بانتهاء العقد</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.employeeContracts.contractExpiryNoticePeriod}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeContracts: {
                              ...draft.notifications.employeeContracts,
                              contractExpiryNoticePeriod: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold">عدد أيام التنبيه</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.employeeContracts.alertDaysBefore}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeContracts: {
                              ...draft.notifications.employeeContracts,
                              alertDaysBefore: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold">المدة القصوى لانتهاء الإشعارات</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.employeeContracts.maxNotificationExpiryDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            employeeContracts: {
                              ...draft.notifications.employeeContracts,
                              maxNotificationExpiryDays: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                </div>
                {renderAudienceGrid(draft.notifications.employeeContracts.audience, (patch) =>
                  setDraft({
                    ...draft,
                    notifications: {
                      ...draft.notifications,
                      employeeContracts: {
                        ...draft.notifications.employeeContracts,
                        audience: { ...draft.notifications.employeeContracts.audience, ...patch },
                      },
                    },
                  }),
                )}
              </div>

              {/* Company & Branch Documents Notifications */}
              <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 space-y-3">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-[#1574b8]" />
                  إشعارات مستندات الفروع والشركات
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.notifications.companyBranchDocuments.enabled}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            companyBranchDocuments: {
                              ...draft.notifications.companyBranchDocuments,
                              enabled: e.target.checked,
                            },
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                    <span>تفعيل إشعارات مستندات الأفرع والشركات</span>
                  </label>
                  <div className="space-y-1">
                    <label className="font-bold">عدد أيام التنبيه</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.companyBranchDocuments.alertDaysBefore}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            companyBranchDocuments: {
                              ...draft.notifications.companyBranchDocuments,
                              alertDaysBefore: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold">المدة القصوى لانتهاء الإشعارات</label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canManage}
                      value={draft.notifications.companyBranchDocuments.maxNotificationExpiryDays}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          notifications: {
                            ...draft.notifications,
                            companyBranchDocuments: {
                              ...draft.notifications.companyBranchDocuments,
                              maxNotificationExpiryDays: Number(e.target.value) || 0,
                            },
                          },
                        })
                      }
                      className="w-full h-9 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                </div>
                {renderAudienceGrid(
                  draft.notifications.companyBranchDocuments.audience,
                  (patch) =>
                    setDraft({
                      ...draft,
                      notifications: {
                        ...draft.notifications,
                        companyBranchDocuments: {
                          ...draft.notifications.companyBranchDocuments,
                          audience: {
                            ...draft.notifications.companyBranchDocuments.audience,
                            ...patch,
                          },
                        },
                      },
                    }),
                )}
              </div>
            </div>
          )}

          {/* ============== 7. اعدادات مسارات البرامج ============== */}
          {activeTab === "program_paths" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-4 shadow-2xs text-xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-[#1574b8]" />
                اعدادات مسارات البرامج
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block font-bold">مسار الحسابات</label>
                  <input
                    type="url"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.programPaths.accountsPath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: { ...draft.programPaths, accountsPath: e.target.value },
                      })
                    }
                    placeholder="https://accounting.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">مسار الدخول الموحد</label>
                  <input
                    type="url"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.programPaths.ssoPath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: { ...draft.programPaths, ssoPath: e.target.value },
                      })
                    }
                    placeholder="https://sso.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">مسار الخدمات المساندة</label>
                  <input
                    type="url"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.programPaths.supportServicesPath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: {
                          ...draft.programPaths,
                          supportServicesPath: e.target.value,
                        },
                      })
                    }
                    placeholder="https://services.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">مسار حسابات الطلاب</label>
                  <input
                    type="url"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.programPaths.studentAccountsPath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: {
                          ...draft.programPaths,
                          studentAccountsPath: e.target.value,
                        },
                      })
                    }
                    placeholder="https://students.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">مسار المستودعات</label>
                  <input
                    type="url"
                    dir="ltr"
                    disabled={!canManage}
                    value={draft.programPaths.warehousesPath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: { ...draft.programPaths, warehousesPath: e.target.value },
                      })
                    }
                    placeholder="https://inventory.company.com"
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono text-xs"
                  />
                </div>
                <label className="flex flex-col justify-center gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer">
                  <span className="font-bold">إظهار شاشات الربط مع BioTime</span>
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={draft.programPaths.showBioTimeScreens}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        programPaths: {
                          ...draft.programPaths,
                          showBioTimeScreens: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#1574b8]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ============== 8. تهيئة البنك ============== */}
          {activeTab === "bank_setup" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-4 shadow-2xs text-xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[#1574b8]" />
                تهيئة البنك
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block font-bold">رقم الحساب للصراف (طول الرقم)</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canManage}
                    value={draft.bankSetup.atmAccountLength}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        bankSetup: {
                          ...draft.bankSetup,
                          atmAccountLength: Number(e.target.value) || 10,
                        },
                      })
                    }
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">رقم الحساب للبنك (طول الآيبان / الحساب)</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canManage}
                    value={draft.bankSetup.bankAccountLength}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        bankSetup: {
                          ...draft.bankSetup,
                          bankAccountLength: Number(e.target.value) || 24,
                        },
                      })
                    }
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div className="space-y-1.5">
                  <label className="block font-bold">رقم الحساب للكفالة</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canManage}
                    value={draft.bankSetup.kafalaAccountLength}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        bankSetup: {
                          ...draft.bankSetup,
                          kafalaAccountLength: Number(e.target.value) || 10,
                        },
                      })
                    }
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block font-bold">رقم العميل للكفالة</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    disabled={!canManage}
                    value={draft.bankSetup.kafalaClientLength}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        bankSetup: {
                          ...draft.bankSetup,
                          kafalaClientLength: Number(e.target.value) || 10,
                        },
                      })
                    }
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono"
                  />
                </div>
                <div className="space-y-2">
                  <span className="block font-bold">نوع البنك</span>
                  <div className="flex items-center gap-4 h-10">
                    {(
                      [
                        { id: "saudi", label: "سعودي" },
                        { id: "egyptian", label: "مصري" },
                        { id: "qatari", label: "قطري" },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.id}
                        className="inline-flex items-center gap-1.5 font-bold cursor-pointer"
                      >
                        <input
                          type="radio"
                          name="bankCountryType"
                          disabled={!canManage}
                          checked={draft.bankSetup.bankCountryType === opt.id}
                          onChange={() =>
                            setDraft({
                              ...draft,
                              bankSetup: { ...draft.bankSetup, bankCountryType: opt.id },
                            })
                          }
                          className="accent-[#1574b8]"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ============== 9. إعدادات الطلبات ============== */}
          {activeTab === "requests_settings" && (
            <div className="rounded-2xl border border-border/70 bg-slate-50/75 dark:bg-muted/20 p-4 sm:p-5 space-y-5 shadow-2xs text-xs">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#1574b8]" />
                إعدادات الطلبات
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="flex flex-col gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer">
                  <span className="font-bold">إلزامية شهادة الآيبان في طلب تحديث بيانات البنك</span>
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={draft.requestsSettings.requireIbanCertificateOnBankUpdate}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        requestsSettings: {
                          ...draft.requestsSettings,
                          requireIbanCertificateOnBankUpdate: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#1574b8]"
                  />
                </label>
                <label className="flex flex-col gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer">
                  <span className="font-bold">اعتماد المدير المباشر لطلب تحديث بيانات البنك</span>
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={draft.requestsSettings.requireManagerApprovalOnBankUpdate}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        requestsSettings: {
                          ...draft.requestsSettings,
                          requireManagerApprovalOnBankUpdate: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#1574b8]"
                  />
                </label>
                <label className="flex flex-col gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer">
                  <span className="font-bold">إلزامية الملاحظات والمرفقات للأذونات</span>
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={draft.requestsSettings.requireNotesAndAttachmentsForPermissions}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        requestsSettings: {
                          ...draft.requestsSettings,
                          requireNotesAndAttachmentsForPermissions: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#1574b8]"
                  />
                </label>
              </div>

              <div className="space-y-1.5 max-w-md">
                <label className="block font-bold">
                  المستخدمون المستلمون لبريد طلبات اعتماد جهاز بصمة جديد
                </label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={draft.requestsSettings.newBiometricDeviceApprovers}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      requestsSettings: {
                        ...draft.requestsSettings,
                        newBiometricDeviceApprovers: e.target.value,
                      },
                    })
                  }
                  placeholder="اختر أو أدخل البريد الإلكتروني للمعتمدين..."
                  className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </div>

              {/* إذن الذهاب والعودة من البصمة */}
              <div className="pt-4 border-t border-border/60 space-y-3">
                <div className="font-black text-foreground flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-[#1574b8]" />
                  إذن الذهاب والعودة من البصمة
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <label className="flex flex-col gap-2 rounded-xl border border-border/60 bg-background/80 p-3 cursor-pointer">
                    <span className="font-bold">تفعيل احتساب إذن الذهاب والعودة</span>
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.requestsSettings.enableGoReturnPermissionFromBiometric}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          requestsSettings: {
                            ...draft.requestsSettings,
                            enableGoReturnPermissionFromBiometric: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#1574b8]"
                    />
                  </label>
                  <div className="space-y-1.5">
                    <label className="block font-bold">أقل فرق بين بصمتين (دقيقة)</label>
                    <input
                      type="number"
                      min={1}
                      max={120}
                      disabled={!canManage}
                      value={draft.requestsSettings.minMinutesBetweenTwoPunches}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          requestsSettings: {
                            ...draft.requestsSettings,
                            minMinutesBetweenTwoPunches: Number(e.target.value) || 5,
                          },
                        })
                      }
                      className="w-full h-10 rounded-lg border border-border bg-background px-3 font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold">طريقة الاحتساب</label>
                    <select
                      disabled={!canManage}
                      value={draft.requestsSettings.goReturnCalcMethod}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          requestsSettings: {
                            ...draft.requestsSettings,
                            goReturnCalcMethod: e.target.value as
                              | "same_as_late_policy"
                              | "exact_minutes"
                              | "tiered_slices",
                          },
                        })
                      }
                      className="w-full h-10 rounded-lg border border-border bg-background px-3"
                    >
                      <option value="same_as_late_policy">نفس طريقة لائحة التأخير</option>
                      <option value="exact_minutes">احتساب الدقائق الفعلية</option>
                      <option value="tiered_slices">شرائح خصم متدرجة</option>
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  البصمة التي تأتي بعد سابقتها بأقل من هذا الفرق تعتبر ضغطة مكررة ولا تُحتسب. شرائح الخصم تُضبط من لائحة تأخير إذن الذهاب والعودة.
                </p>
              </div>
            </div>
          )}

          {/* Centered Green Save Button Matching All 9 Screenshots */}
          {canManage && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                data-testid="general-program-save-btn"
                onClick={handleSave}
                className="rounded-full bg-[#0f7d41] hover:bg-[#0c6635] text-white font-bold text-xs px-12 h-10 shadow-sm gap-2 cursor-pointer"
              >
                <Save className="h-4 w-4" />
                حفظ
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
