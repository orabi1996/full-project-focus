import React, { useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  FileText,
  Folder,
  Globe,
  GraduationCap,
  HeartPulse,
  IdCard,
  Layers,
  List,
  Menu,
  Pencil,
  PieChart,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings,
  Signpost,
  Trash2,
  UserSquare2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { LeaveTypePolicy } from "../../types";
import { Button } from "../ui/button";
import { buildPrintTitle, renderPrintDocument } from "../../lib/utils/print-window";
import {
  BASIC_LOOKUP_MENU_ITEMS,
  BASIC_LOOKUP_TOP_TABS,
  JOB_LEVEL_TYPE_OPTIONS,
  type BasicDataLookupsState,
  type BasicLookupItem,
  type BasicLookupKey,
  type BasicLookupTopTabId,
} from "../../lib/domains/setup/basic-data-setup-store";

interface BasicDataLookupsPanelProps {
  value: BasicDataLookupsState;
  leaveTypes: LeaveTypePolicy[];
  companyNameAr?: string;
  canManage: boolean;
  onChange: (next: BasicDataLookupsState) => void;
}

const LOOKUP_ICONS: Record<BasicLookupKey, React.ComponentType<{ className?: string }>> = {
  tracks: Signpost,
  mainDepartments: Layers,
  departments: Folder,
  jobLevels: List,
  jobCategories: Briefcase,
  specialties: IdCard,
  sectors: PieChart,
  currentJobs: Settings,
  jobTitles: UserSquare2,
  nationalities: Globe,
  religions: Database,
  maritalStatuses: UserSquare2,
  banks: Building2,
  cities: Signpost,
  contractTypes: FileText,
  documentTypes: Folder,
  qualifications: GraduationCap,
  grades: List,
  insuranceCompanies: HeartPulse,
  insuranceClasses: Layers,
};

const LOOKUP_PRINT_CSS = `
@page { size: A4 portrait; margin: 14mm; }
body { font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif; color: #0f172a; direction: rtl; margin: 0; padding: 16px; }
h1 { font-family: "Alexandria", "IBM Plex Sans Arabic", sans-serif; font-size: 18px; margin: 0 0 6px; color: #0066ff; }
p.sub { font-size: 11px; color: #64748b; margin: 0 0 14px; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th { background: #f1f5f9; color: #0f172a; padding: 8px 10px; text-align: right; border: 1px solid #cbd5e1; font-weight: 700; }
td { padding: 7px 10px; border: 1px solid #e2e8f0; text-align: right; }
tr:nth-child(even) td { background: #f8fafc; }
`;

export const BasicDataLookupsPanel: React.FC<BasicDataLookupsPanelProps> = ({
  value,
  leaveTypes,
  companyNameAr,
  canManage,
  onChange,
}) => {
  const [activeTopTab, setActiveTopTab] = useState<BasicLookupTopTabId>("work_data");
  const [activeKey, setActiveKey] = useState<BasicLookupKey>("tracks");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Form states (Add / Edit inline top card)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [levelType, setLevelType] = useState<string>("افتراضي");
  const [linkedLeaves, setLinkedLeaves] = useState<string[]>([]);
  const [leavePickerOpen, setLeavePickerOpen] = useState(false);

  // Table search, column filters & pagination
  const [globalSearch, setGlobalSearch] = useState("");
  const [filterAr, setFilterAr] = useState("");
  const [filterEn, setFilterEn] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterLeaves, setFilterLeaves] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);

  const visibleMenuItems = useMemo(
    () => BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === activeTopTab),
    [activeTopTab],
  );

  const activeMeta = useMemo(
    () =>
      BASIC_LOOKUP_MENU_ITEMS.find((m) => m.key === activeKey) ??
      visibleMenuItems[0] ??
      BASIC_LOOKUP_MENU_ITEMS[0],
    [activeKey, visibleMenuItems],
  );

  const availableLeaveOptions = useMemo(() => {
    const live = leaveTypes
      .map((lt) => lt.nameAr?.trim())
      .filter((n): n is string => Boolean(n));
    if (live.length > 0) return Array.from(new Set(live));
    return [
      "إجازة سنوية 30 يوم",
      "إجازة بدون راتب",
      "إجازة مرضية",
      "إجازة زواج",
      "إجازة وفاة",
      "إجازة أمومة / وضع",
    ];
  }, [leaveTypes]);

  const resetForm = () => {
    setEditingId(null);
    setNameAr("");
    setNameEn("");
    setLevelType("افتراضي");
    setLinkedLeaves([]);
    setLeavePickerOpen(false);
  };

  const resetFilters = () => {
    setGlobalSearch("");
    setFilterAr("");
    setFilterEn("");
    setFilterType("");
    setFilterLeaves("");
    setPage(1);
  };

  const handleSelectTopTab = (tabId: BasicLookupTopTabId) => {
    setActiveTopTab(tabId);
    const first = BASIC_LOOKUP_MENU_ITEMS.find((m) => m.topTab === tabId);
    if (first) setActiveKey(first.key);
    resetForm();
    resetFilters();
  };

  const handleSelectKey = (key: BasicLookupKey) => {
    setActiveKey(key);
    resetForm();
    resetFilters();
  };

  const items = value[activeMeta.key] ?? [];

  const filteredItems = useMemo(() => {
    const g = globalSearch.trim().toLowerCase();
    const fAr = filterAr.trim().toLowerCase();
    const fEn = filterEn.trim().toLowerCase();
    const fType = filterType.trim().toLowerCase();
    const fLeaves = filterLeaves.trim().toLowerCase();

    return items.filter((item) => {
      const arStr = (item.nameAr || "").toLowerCase();
      const enStr = (item.nameEn || "").toLowerCase();
      const typeStr = (item.levelType || "").toLowerCase();
      const leavesStr = (item.linkedLeaves || []).join(" ").toLowerCase();

      if (fAr && !arStr.includes(fAr)) return false;
      if (fEn && !enStr.includes(fEn)) return false;
      if (fType && !typeStr.includes(fType)) return false;
      if (fLeaves && !leavesStr.includes(fLeaves)) return false;
      if (g && !`${arStr} ${enStr} ${typeStr} ${leavesStr}`.includes(g)) return false;
      return true;
    });
  }, [items, globalSearch, filterAr, filterEn, filterType, filterLeaves]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);

  const handleSaveItem = () => {
    if (!canManage) {
      toast.error("ليس لديك صلاحية التعديل على البيانات الأساسية");
      return;
    }
    const cleanAr = nameAr.trim();
    if (!cleanAr) {
      toast.error(`يرجى إدخال الاسم بالعربية (${activeMeta.titleAr})`);
      return;
    }

    const nextRow: BasicLookupItem = {
      id: editingId ?? `${activeMeta.key}_${Date.now()}`,
      nameAr: cleanAr,
      nameEn: nameEn.trim() || undefined,
      ...(activeMeta.hasLevelType ? { levelType: levelType || "افتراضي" } : {}),
      ...(activeMeta.hasLinkedLeaves ? { linkedLeaves: [...linkedLeaves] } : {}),
    };

    const nextList = editingId
      ? items.map((row) => (row.id === editingId ? nextRow : row))
      : [nextRow, ...items];

    onChange({
      ...value,
      [activeMeta.key]: nextList,
    });
    toast.success(
      editingId
        ? `تم تحديث سجل «${cleanAr}» بنجاح`
        : `تمت إضافة «${cleanAr}» إلى ${activeMeta.titleAr} بنجاح`,
    );
    resetForm();
  };

  const handleStartEdit = (row: BasicLookupItem) => {
    setEditingId(row.id);
    setNameAr(row.nameAr);
    setNameEn(row.nameEn ?? "");
    setLevelType(row.levelType ?? "افتراضي");
    setLinkedLeaves(row.linkedLeaves ?? []);
    setLeavePickerOpen(false);
  };

  const handleDelete = (id: string) => {
    if (!canManage) return;
    const nextList = items.filter((row) => row.id !== id);
    onChange({
      ...value,
      [activeMeta.key]: nextList,
    });
    if (editingId === id) resetForm();
    toast.success("تم حذف العنصر بنجاح");
  };

  const toggleLinkedLeave = (leaveName: string) => {
    setLinkedLeaves((prev) =>
      prev.includes(leaveName) ? prev.filter((l) => l !== leaveName) : [...prev, leaveName],
    );
  };

  const handleExportCsv = () => {
    const headers = [
      "الاسم بالعربية",
      "الاسم بالإنجليزية",
      ...(activeMeta.hasLevelType ? ["النوع"] : []),
      ...(activeMeta.hasLinkedLeaves ? ["الإجازات المرتبطة"] : []),
    ];
    const escapeCell = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredItems.map((r) => [
      r.nameAr,
      r.nameEn ?? "",
      ...(activeMeta.hasLevelType ? [r.levelType ?? ""] : []),
      ...(activeMeta.hasLinkedLeaves ? [(r.linkedLeaves ?? []).join("، ")] : []),
    ]);
    const csv =
      "\uFEFF" +
      [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
        "\n",
      );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `basic-data-${activeMeta.key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`تم تصدير جدول ${activeMeta.titleAr} إلى Excel/CSV`);
  };

  const handlePrintPdf = () => {
    const printWin = window.open("", "_blank", "width=920,height=1050");
    if (!printWin) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة");
      return;
    }
    const container = document.createElement("div");
    const h1 = document.createElement("h1");
    h1.textContent = `${activeMeta.titleAr} — ${companyNameAr || "Focus HRMS"}`;
    const sub = document.createElement("p");
    sub.className = "sub";
    sub.textContent = `إجمالي السجلات: ${filteredItems.length} • تاريخ الطباعة: ${new Date().toLocaleDateString("ar-SA")}`;
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    const cols = [
      "الاسم بالعربية",
      "الاسم بالإنجليزية",
      ...(activeMeta.hasLevelType ? ["النوع"] : []),
      ...(activeMeta.hasLinkedLeaves ? ["الإجازات المرتبطة"] : []),
    ];
    for (const col of cols) {
      const th = document.createElement("th");
      th.textContent = col;
      trHead.appendChild(th);
    }
    thead.appendChild(trHead);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const row of filteredItems) {
      const tr = document.createElement("tr");
      const vals = [
        row.nameAr,
        row.nameEn ?? "",
        ...(activeMeta.hasLevelType ? [row.levelType ?? ""] : []),
        ...(activeMeta.hasLinkedLeaves ? [(row.linkedLeaves ?? []).join("، ")] : []),
      ];
      for (const val of vals) {
        const td = document.createElement("td");
        td.textContent = val;
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    container.appendChild(h1);
    container.appendChild(sub);
    container.appendChild(table);

    renderPrintDocument(printWin.document, {
      title: buildPrintTitle("تهيئة البيانات الأساسية", activeMeta.titleAr),
      css: LOOKUP_PRINT_CSS,
      body: container,
    });
    printWin.focus();
    window.setTimeout(() => printWin.print(), 250);
  };

  const ActiveIcon = LOOKUP_ICONS[activeMeta.key];
  const topTabTitle =
    BASIC_LOOKUP_TOP_TABS.find((t) => t.id === activeTopTab)?.titleAr ?? "اعدادات بيانات العمل";

  return (
    <div data-testid="basic-data-lookups-panel" className="space-y-4" dir="rtl">
      {/* Focus HRMS Material 3 Pill Tabs Strip */}
      <div
        data-testid="basic-lookups-top-tabs"
        className="classera-tabs-strip"
      >
        {BASIC_LOOKUP_TOP_TABS.map((tab) => {
          const isActive = activeTopTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`lookup-top-tab-${tab.id}`}
              onClick={() => handleSelectTopTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground hover:bg-card/70"
              }`}
            >
              {tab.titleAr}
            </button>
          );
        })}
      </div>

      {/* Main Split: Right-Hand Collapsible Menu + Left-Hand Form & DataGrid */}
      <div
        className={`grid grid-cols-1 gap-4 items-start ${
          sidebarCollapsed
            ? "lg:grid-cols-[64px_minmax(0,1fr)]"
            : "lg:grid-cols-[230px_minmax(0,1fr)]"
        }`}
      >
        {/* Right-Hand Vertical Menu (9 items for اعدادات بيانات العمل) */}
        <aside
          data-testid="basic-lookups-side-menu"
          className="rounded-2xl border border-border/80 bg-card p-2.5 shadow-2xs space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2 px-1.5 py-1.5 border-b border-border/60">
            {!sidebarCollapsed && (
              <span className="text-xs font-black text-foreground truncate">{topTabTitle}</span>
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
            {visibleMenuItems.map((menu) => {
              const Icon = LOOKUP_ICONS[menu.key];
              const isActive = activeMeta.key === menu.key;
              return (
                <button
                  key={menu.key}
                  type="button"
                  data-testid={`lookup-menu-${menu.key}`}
                  title={menu.titleAr}
                  onClick={() => handleSelectKey(menu.key)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition-all cursor-pointer text-start ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-foreground/80 hover:bg-muted/70 hover:text-foreground"
                  } ${sidebarCollapsed ? "justify-center px-0" : ""}`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isActive ? "text-primary-foreground" : "text-primary"}`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{menu.titleAr}</span>}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Left-Hand Content Canvas: Input Card + Toolbar + Navy Header DataGrid + Pagination */}
        <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs space-y-4 min-w-0">
          {/* Focus HRMS M3 Input Card */}
          <div className="rounded-2xl border border-border/70 bg-muted/20 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <ActiveIcon className="h-4 w-4 text-primary" />
                <span>{activeMeta.titleAr}</span>
                {editingId && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-300">
                    وضع التعديل
                  </span>
                )}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-bold text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  إلغاء التعديل
                </button>
              )}
            </div>

            <div
              className={`grid grid-cols-1 gap-3.5 items-end text-xs ${
                activeMeta.hasLevelType
                  ? "md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_180px_auto]"
                  : activeMeta.hasLinkedLeaves
                    ? "md:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]"
                    : "md:grid-cols-[1fr_1fr_auto]"
              }`}
            >
              <div className="space-y-1.5">
                <label className="block font-bold text-foreground/90">الاسم بالعربية</label>
                <input
                  type="text"
                  disabled={!canManage}
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveItem();
                  }}
                  placeholder={`أدخل ${activeMeta.titleAr} بالعربية...`}
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-foreground/90">الاسم بالإنجليزية</label>
                <input
                  type="text"
                  dir="ltr"
                  disabled={!canManage}
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveItem();
                  }}
                  placeholder="English name..."
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs"
                />
              </div>

              {activeMeta.hasLinkedLeaves && (
                <div className="space-y-1.5 relative">
                  <label className="block font-bold text-foreground/90">الإجازات المرتبطة</label>
                  <button
                    type="button"
                    disabled={!canManage}
                    onClick={() => setLeavePickerOpen((o) => !o)}
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs text-start truncate flex items-center justify-between gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <span className="truncate text-foreground/85">
                      {linkedLeaves.length > 0 ? linkedLeaves.join("، ") : "اختر ..."}
                    </span>
                    <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                      {linkedLeaves.length > 0 ? `(${linkedLeaves.length})` : "▾"}
                    </span>
                  </button>
                  {leavePickerOpen && canManage && (
                    <div className="absolute top-16 start-0 end-0 z-30 rounded-xl border border-border bg-card p-2 shadow-xl space-y-1 max-h-48 overflow-y-auto">
                      {availableLeaveOptions.map((leaveName) => (
                        <label
                          key={leaveName}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={linkedLeaves.includes(leaveName)}
                            onChange={() => toggleLinkedLeave(leaveName)}
                            className="accent-primary"
                          />
                          <span className="text-xs font-semibold">{leaveName}</span>
                        </label>
                      ))}
                      <div className="pt-1 border-t border-border/60 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setLeavePickerOpen(false)}
                          className="text-[11px] font-bold text-primary px-2 py-0.5 cursor-pointer"
                        >
                          تم
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeMeta.hasLevelType && (
                <div className="space-y-1.5">
                  <label className="block font-bold text-foreground/90">النوع</label>
                  <select
                    disabled={!canManage}
                    value={levelType}
                    onChange={(e) => setLevelType(e.target.value)}
                    className="w-full h-10 rounded-lg border border-border bg-background px-3 text-xs"
                  >
                    {JOB_LEVEL_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canManage && (
                <Button
                  type="button"
                  data-testid="lookup-save-btn"
                  onClick={handleSaveItem}
                  className="classera-btn-primary rounded-full font-bold text-xs h-10 px-6 gap-1.5 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {editingId ? "تحديث" : "حفظ"}
                </Button>
              )}
            </div>
          </div>

          {/* Focus HRMS Modern Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={`بحث في ${activeMeta.titleAr}...`}
                className="w-full h-9 rounded-full border border-border/80 bg-background ps-8 pe-3 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportCsv}
                className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                تصدير Excel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handlePrintPdf}
                className="rounded-full text-xs font-bold h-8 px-3.5 gap-1.5 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-primary" />
                طباعة PDF
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetFilters}
                title="إعادة ضبط الفلاتر"
                className="rounded-full text-xs font-bold h-8 px-3 gap-1 text-muted-foreground cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                إعادة ضبط
              </Button>
            </div>
          </div>

          {/* Focus HRMS Clean M3 Table with Inline Column Filters */}
          <div className="rounded-2xl border border-border/80 overflow-hidden bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="classera-table-head">
                    <th className="py-3 px-4 text-start">الاسم بالعربية</th>
                    <th className="py-3 px-4 text-start">الاسم بالإنجليزية</th>
                    {activeMeta.hasLevelType && (
                      <th className="py-3 px-4 text-start">النوع</th>
                    )}
                    {activeMeta.hasLinkedLeaves && (
                      <th className="py-3 px-4 text-start">الإجازات المرتبطة</th>
                    )}
                    <th className="py-3 px-4 text-end w-28">الإجراءات</th>
                  </tr>
                  {/* Inline Per-Column Filter Row */}
                  <tr className="bg-muted/20 border-b border-border/60">
                    <th className="p-2">
                      <input
                        type="text"
                        value={filterAr}
                        onChange={(e) => {
                          setFilterAr(e.target.value);
                          setPage(1);
                        }}
                        placeholder="تصفية بالعربية..."
                        className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                      />
                    </th>
                    <th className="p-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={filterEn}
                        onChange={(e) => {
                          setFilterEn(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Filter..."
                        className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                      />
                    </th>
                    {activeMeta.hasLevelType && (
                      <th className="p-2">
                        <input
                          type="text"
                          value={filterType}
                          onChange={(e) => {
                            setFilterType(e.target.value);
                            setPage(1);
                          }}
                          placeholder="النوع..."
                          className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                        />
                      </th>
                    )}
                    {activeMeta.hasLinkedLeaves && (
                      <th className="p-2">
                        <input
                          type="text"
                          value={filterLeaves}
                          onChange={(e) => {
                            setFilterLeaves(e.target.value);
                            setPage(1);
                          }}
                          placeholder="بحث بالإجازة..."
                          className="w-full h-8 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-normal"
                        />
                      </th>
                    )}
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {pagedItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={
                          3 +
                          (activeMeta.hasLevelType ? 1 : 0) +
                          (activeMeta.hasLinkedLeaves ? 1 : 0)
                        }
                        className="py-10 text-center text-muted-foreground"
                      >
                        لا توجد بيانات مطابقة حالياً في «{activeMeta.titleAr}».
                      </td>
                    </tr>
                  ) : (
                    pagedItems.map((row) => (
                      <tr key={row.id} className="classera-table-row">
                        <td className="py-3 px-4 font-bold text-foreground">{row.nameAr}</td>
                        <td dir="ltr" className="py-3 px-4 text-start text-muted-foreground font-mono">
                          {row.nameEn || "—"}
                        </td>
                        {activeMeta.hasLevelType && (
                          <td className="py-3 px-4 font-semibold text-foreground/90">
                            {row.levelType || "افتراضي"}
                          </td>
                        )}
                        {activeMeta.hasLinkedLeaves && (
                          <td className="py-3 px-4 text-muted-foreground max-w-[280px] truncate">
                            {(row.linkedLeaves ?? []).join("، ") || "—"}
                          </td>
                        )}
                        <td className="py-2.5 px-4">
                          {canManage && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleStartEdit(row)}
                                title="تعديل"
                                className="h-7 w-7 p-0 rounded-lg text-primary hover:bg-primary/10 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleDelete(row.id)}
                                title="حذف"
                                className="h-7 w-7 p-0 rounded-lg text-destructive hover:bg-destructive/10 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination Footer Matching Screenshots (5 | 10 | 20 + صفحه X من Y) */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              {[5, 10, 20].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  className={`h-7 min-w-7 px-2 rounded-md font-mono font-bold transition-colors cursor-pointer ${
                    pageSize === size
                      ? "bg-muted text-foreground border border-border"
                      : "hover:bg-muted/60"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded-md border border-border/70 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة السابقة"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <span className="h-7 min-w-7 px-2 rounded-md bg-muted text-foreground font-mono font-bold flex items-center justify-center">
                {safePage}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 rounded-md border border-border/70 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                aria-label="الصفحة التالية"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="font-semibold ms-1">
                صفحة {safePage} من {totalPages} ({filteredItems.length} عنصر)
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
