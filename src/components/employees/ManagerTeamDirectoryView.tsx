import React, { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  Users,
  Search,
  Building2,
  MapPin,
  Eye,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  ShieldCheck,
  Mail,
  Phone,
  Briefcase,
  SlidersHorizontal,
  RotateCcw,
  X,
  ArrowUpDown,
  AlertTriangle,
  Globe,
  FileSignature,
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { getDefaultHrCartoonAvatar } from "../../lib/utils/hr-cartoon-avatars";
import { isSaudiNationality } from "../../lib/domains/employees/completion";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import type { ContractType, Employee } from "../../types";

const PAGE_SIZE = 20;

type TeamQuickPreset = "all" | "saudi" | "expat" | "male" | "female" | "expiring_docs";
type TeamSortBy = "name_asc" | "name_desc" | "emp_no" | "hire_desc" | "hire_asc";

const CONTRACT_TYPE_LABELS_AR: Record<ContractType, string> = {
  full_time: "دوام كامل",
  part_time: "دوام جزئي",
  contractor: "متعاقد",
  seasonal: "موسمي",
  internship: "تدريب",
};

function hasExpiringDocWithinDays(emp: Employee, daysThreshold = 60): boolean {
  const now = Date.now();
  const limitMs = daysThreshold * 86_400_000;
  const dates = [emp.nationalIdExpiry, emp.passportExpiry, emp.contractEndDate];
  for (const raw of dates) {
    if (!raw) continue;
    const ts = Date.parse(raw);
    if (!Number.isFinite(ts)) continue;
    if (ts - now <= limitMs) return true;
  }
  return false;
}

export const ManagerTeamDirectoryView: React.FC = () => {
  const navigate = useNavigate();
  const {
    currentUser,
    employees,
    workLocations,
    orgUnits,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState("");
  const [quickPreset, setQuickPreset] = useState<TeamQuickPreset>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "on_leave" | "probation">("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [jobTitleFilter, setJobTitleFilter] = useState<string>("all");
  const [contractTypeFilter, setContractTypeFilter] = useState<string>("all");
  const [nationalityFilter, setNationalityFilter] = useState<string>("all");
  const [genderFilter, setGenderFilter] = useState<"all" | "male" | "female">("all");
  const [sortBy, setSortBy] = useState<TeamSortBy>("name_asc");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(true);
  const [page, setPage] = useState(1);

  const openProfile = (employeeId: string) => {
    void navigate({ to: "/employees/$employeeId", params: { employeeId } });
  };

  // Strictly direct reports of the logged-in line_manager (no other org employees, no financial columns)
  const directReports = useMemo(() => {
    if (!currentUser?.id) return [];
    return employees.filter(
      (e) =>
        e.managerId === currentUser.id &&
        e.id !== currentUser.id &&
        e.status !== "terminated",
    );
  }, [employees, currentUser?.id]);

  const locationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of workLocations) {
      map.set(loc.id, loc.nameAr || loc.nameEn || "");
    }
    return map;
  }, [workLocations]);

  const deptMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of orgUnits) {
      map.set(u.id, u.nameAr || u.nameEn || "");
    }
    return map;
  }, [orgUnits]);

  const getEmpBranch = (emp: Employee) =>
    emp.workLocationName || (emp.workLocationId ? locationMap.get(emp.workLocationId) : "") || "";

  const getEmpDept = (emp: Employee) =>
    emp.departmentName || (emp.departmentId ? deptMap.get(emp.departmentId) : "") || "";

  const availableBranches = useMemo(() => {
    const set = new Set<string>();
    for (const emp of directReports) {
      const name = getEmpBranch(emp);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports, locationMap]);

  const availableDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const emp of directReports) {
      const name = getEmpDept(emp);
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports, deptMap]);

  const availableJobTitles = useMemo(() => {
    const set = new Set<string>();
    for (const emp of directReports) {
      if (emp.jobTitleAr?.trim()) set.add(emp.jobTitleAr.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports]);

  const availableNationalities = useMemo(() => {
    const set = new Set<string>();
    for (const emp of directReports) {
      if (emp.nationality?.trim()) set.add(emp.nationality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports]);

  const counts = useMemo(() => {
    return {
      all: directReports.length,
      active: directReports.filter((e) => e.status === "active").length,
      on_leave: directReports.filter((e) => e.status === "on_leave").length,
      probation: directReports.filter((e) => e.status === "probation").length,
      saudi: directReports.filter((e) => isSaudiNationality(e.nationality)).length,
      expat: directReports.filter((e) => !isSaudiNationality(e.nationality)).length,
      male: directReports.filter((e) => e.gender === "male").length,
      female: directReports.filter((e) => e.gender === "female").length,
      expiringDocs: directReports.filter((e) => hasExpiringDocWithinDays(e, 60)).length,
    };
  }, [directReports]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count++;
    if (quickPreset !== "all") count++;
    if (statusFilter !== "all") count++;
    if (deptFilter !== "all") count++;
    if (branchFilter !== "all") count++;
    if (jobTitleFilter !== "all") count++;
    if (contractTypeFilter !== "all") count++;
    if (nationalityFilter !== "all") count++;
    if (genderFilter !== "all") count++;
    return count;
  }, [
    searchQuery,
    quickPreset,
    statusFilter,
    deptFilter,
    branchFilter,
    jobTitleFilter,
    contractTypeFilter,
    nationalityFilter,
    genderFilter,
  ]);

  const resetAllFilters = () => {
    setSearchQuery("");
    setQuickPreset("all");
    setStatusFilter("all");
    setDeptFilter("all");
    setBranchFilter("all");
    setJobTitleFilter("all");
    setContractTypeFilter("all");
    setNationalityFilter("all");
    setGenderFilter("all");
    setSortBy("name_asc");
    setPage(1);
  };

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = directReports.filter((emp) => {
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      if (quickPreset === "saudi" && !isSaudiNationality(emp.nationality)) return false;
      if (quickPreset === "expat" && isSaudiNationality(emp.nationality)) return false;
      if (quickPreset === "male" && emp.gender !== "male") return false;
      if (quickPreset === "female" && emp.gender !== "female") return false;
      if (quickPreset === "expiring_docs" && !hasExpiringDocWithinDays(emp, 60)) return false;

      const empBranch = getEmpBranch(emp);
      const empDept = getEmpDept(emp);
      if (branchFilter !== "all" && empBranch !== branchFilter) return false;
      if (deptFilter !== "all" && empDept !== deptFilter) return false;
      if (jobTitleFilter !== "all" && (emp.jobTitleAr || "").trim() !== jobTitleFilter) return false;
      if (contractTypeFilter !== "all" && emp.contractType !== contractTypeFilter) return false;
      if (nationalityFilter !== "all" && (emp.nationality || "").trim() !== nationalityFilter) return false;
      if (genderFilter !== "all" && emp.gender !== genderFilter) return false;

      if (!q) return true;
      return (
        `${emp.firstNameAr || ""} ${emp.lastNameAr || ""}`.toLowerCase().includes(q) ||
        `${emp.firstNameEn || ""} ${emp.lastNameEn || ""}`.toLowerCase().includes(q) ||
        (emp.employeeNo || "").toLowerCase().includes(q) ||
        (emp.jobTitleAr || "").toLowerCase().includes(q) ||
        (emp.email || "").toLowerCase().includes(q) ||
        (emp.phone || "").toLowerCase().includes(q) ||
        empBranch.toLowerCase().includes(q) ||
        empDept.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const nameA = `${a.firstNameAr || ""} ${a.lastNameAr || ""}`.trim();
      const nameB = `${b.firstNameAr || ""} ${b.lastNameAr || ""}`.trim();
      switch (sortBy) {
        case "name_desc":
          return nameB.localeCompare(nameA, "ar");
        case "emp_no":
          return (a.employeeNo || "").localeCompare(b.employeeNo || "", "en", { numeric: true });
        case "hire_desc":
          return (b.hireDate || "").localeCompare(a.hireDate || "");
        case "hire_asc":
          return (a.hireDate || "").localeCompare(b.hireDate || "");
        default:
          return nameA.localeCompare(nameB, "ar");
      }
    });
  }, [
    directReports,
    searchQuery,
    quickPreset,
    statusFilter,
    branchFilter,
    deptFilter,
    jobTitleFilter,
    contractTypeFilter,
    nationalityFilter,
    genderFilter,
    sortBy,
    locationMap,
    deptMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredReports.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredReports.slice(start, start + PAGE_SIZE);
  }, [filteredReports, safePage]);

  const handleFilterChange = (updater: () => void) => {
    updater();
    setPage(1);
  };

  return (
    <div className="space-y-5" dir="rtl" data-testid="manager-team-directory-view">
      {/* Clean Page Header */}
      <div className="rounded-3xl border border-border/80 bg-card px-5 py-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-black text-foreground truncate">
                دليل فريقي المباشر
              </h1>
              <Badge className="rounded-full bg-primary/10 text-primary border border-primary/20 text-xs font-mono font-black">
                {directReports.length} موظف
              </Badge>
              {activeFiltersCount > 0 && (
                <Badge variant="secondary" className="rounded-full text-[11px] font-bold">
                  نتائج الفلترة: {filteredReports.length}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground font-medium mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              البيانات الوظيفية والتشغيلية لفريقك المباشر فقط — الرواتب والبيانات البنكية والمستندات السرية محمية
            </p>
          </div>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => void navigate({ to: "/dashboard" as any })}
          className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 shrink-0 cursor-pointer"
        >
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          العودة للوحة المدير
        </Button>
      </div>

      {/* Compact Status Filter Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { id: "all" as const, label: "إجمالي الفريق", count: counts.all, color: "text-foreground" },
          { id: "active" as const, label: "على رأس العمل", count: counts.active, color: "text-emerald-600" },
          { id: "on_leave" as const, label: "في إجازة", count: counts.on_leave, color: "text-amber-600" },
          { id: "probation" as const, label: "فترة تجربة", count: counts.probation, color: "text-sky-600" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => handleFilterChange(() => setStatusFilter(item.id))}
            className={`rounded-2xl border p-3.5 text-start transition-all cursor-pointer ${
              statusFilter === item.id
                ? "border-primary bg-primary/5 shadow-xs"
                : "border-border/80 bg-card hover:border-primary/40"
            }`}
          >
            <span className="text-[11px] font-bold text-muted-foreground block">{item.label}</span>
            <span className={`text-xl font-black font-mono mt-0.5 block ${item.color}`}>
              {item.count}
            </span>
          </button>
        ))}
      </div>

      {/* Search, Quick Presets & Comprehensive Advanced Filters */}
      <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-2xs space-y-3.5">
        {/* Quick 1-Click Presets Row */}
        <div
          className="flex flex-wrap items-center justify-between gap-2"
          data-testid="manager-team-quick-presets"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all" as const, label: `الكل (${counts.all})` },
              { id: "saudi" as const, label: `سعوديون (${counts.saudi})` },
              { id: "expat" as const, label: `مقيمون (${counts.expat})` },
              { id: "male" as const, label: `ذكور (${counts.male})` },
              { id: "female" as const, label: `إناث (${counts.female})` },
              { id: "expiring_docs" as const, label: `وثائق تنتهي قريباً (${counts.expiringDocs})` },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => handleFilterChange(() => setQuickPreset(chip.id))}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                  quickPreset === chip.id
                    ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                    : chip.id === "expiring_docs" && counts.expiringDocs > 0
                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-400/40 hover:bg-amber-500/15"
                      : "bg-muted/35 text-muted-foreground border-border/70 hover:bg-muted hover:text-foreground"
                }`}
              >
                {chip.id === "expiring_docs" && (
                  <AlertTriangle className="h-3 w-3 inline me-1" aria-hidden="true" />
                )}
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              data-testid="manager-team-toggle-filters-btn"
              className="h-8 rounded-full text-[11px] font-bold gap-1.5 px-3 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              فلاتر متقدمة
              {activeFiltersCount > 0 && (
                <Badge className="h-4 min-w-4 px-1 rounded-full text-[10px] bg-primary text-primary-foreground font-mono">
                  {activeFiltersCount}
                </Badge>
              )}
            </Button>
            {activeFiltersCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetAllFilters}
                data-testid="manager-team-reset-filters-btn"
                className="h-8 rounded-full text-[11px] font-bold gap-1 text-destructive hover:bg-destructive/10 px-3 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                مسح الفلاتر
              </Button>
            )}
          </div>
        </div>

        {/* Row 1: Search + Department + Branch + Sort */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-5 relative">
            <Search
              className="absolute start-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleFilterChange(() => setSearchQuery(e.target.value))}
              data-testid="manager-team-search-input"
              placeholder="ابحث بالاسم، الرقم الوظيفي، المسمى الوظيفي، الفرع أو الجوال..."
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 ps-9 pe-4 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={deptFilter}
              onChange={(e) => handleFilterChange(() => setDeptFilter(e.target.value))}
              data-testid="manager-team-filter-dept"
              aria-label="تصفية حسب الإدارة"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="all">كل الإدارات ({availableDepartments.length})</option>
              {availableDepartments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <select
              value={branchFilter}
              onChange={(e) => handleFilterChange(() => setBranchFilter(e.target.value))}
              data-testid="manager-team-filter-branch"
              aria-label="تصفية حسب الفرع"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="all">كل الفروع ({availableBranches.length})</option>
              {availableBranches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 relative">
            <ArrowUpDown
              className="absolute start-3 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
              aria-hidden="true"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TeamSortBy)}
              data-testid="manager-team-sort"
              aria-label="ترتيب النتائج"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 ps-8 pe-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="name_asc">الاسم (أ ← ي)</option>
              <option value="name_desc">الاسم (ي ← أ)</option>
              <option value="emp_no">الرقم الوظيفي</option>
              <option value="hire_desc">الأحدث التحاقاً</option>
              <option value="hire_asc">الأقدم التحاقاً</option>
            </select>
          </div>
        </div>

        {/* Row 2: Advanced Filters (Job Title, Contract Type, Nationality, Gender) */}
        {showAdvancedFilters && (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1 border-t border-border/50"
            data-testid="manager-team-advanced-filters"
          >
            <div className="relative">
              <Briefcase
                className="absolute start-3 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={jobTitleFilter}
                onChange={(e) => handleFilterChange(() => setJobTitleFilter(e.target.value))}
                data-testid="manager-team-filter-job-title"
                aria-label="تصفية حسب المسمى الوظيفي"
                className="w-full h-9 rounded-full border border-border/80 bg-muted/25 ps-8 pe-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كل المسميات الوظيفية ({availableJobTitles.length})</option>
                {availableJobTitles.map((title) => (
                  <option key={title} value={title}>
                    {title}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <FileSignature
                className="absolute start-3 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={contractTypeFilter}
                onChange={(e) => handleFilterChange(() => setContractTypeFilter(e.target.value))}
                data-testid="manager-team-filter-contract-type"
                aria-label="تصفية حسب نوع العقد"
                className="w-full h-9 rounded-full border border-border/80 bg-muted/25 ps-8 pe-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كل أنواع العقود</option>
                {(Object.entries(CONTRACT_TYPE_LABELS_AR) as Array<[ContractType, string]>).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div className="relative">
              <Globe
                className="absolute start-3 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={nationalityFilter}
                onChange={(e) => handleFilterChange(() => setNationalityFilter(e.target.value))}
                data-testid="manager-team-filter-nationality"
                aria-label="تصفية حسب الجنسية"
                className="w-full h-9 rounded-full border border-border/80 bg-muted/25 ps-8 pe-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="all">كل الجنسيات ({availableNationalities.length})</option>
                {availableNationalities.map((nat) => (
                  <option key={nat} value={nat}>
                    {nat}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={genderFilter}
              onChange={(e) =>
                handleFilterChange(() => setGenderFilter(e.target.value as "all" | "male" | "female"))
              }
              data-testid="manager-team-filter-gender"
              aria-label="تصفية حسب الجنس"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/25 px-3 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="all">الكل (ذكور وإناث)</option>
              <option value="male">ذكور فقط ({counts.male})</option>
              <option value="female">إناث فقط ({counts.female})</option>
            </select>
          </div>
        )}

        {/* Active Filter Badges */}
        {activeFiltersCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-muted-foreground font-bold">الفلاتر النشطة:</span>
            {deptFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                الإدارة: {deptFilter}
                <button type="button" onClick={() => handleFilterChange(() => setDeptFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {branchFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                الفرع: {branchFilter}
                <button type="button" onClick={() => handleFilterChange(() => setBranchFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {jobTitleFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                المسمى: {jobTitleFilter}
                <button type="button" onClick={() => handleFilterChange(() => setJobTitleFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {contractTypeFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                العقد: {CONTRACT_TYPE_LABELS_AR[contractTypeFilter as ContractType] || contractTypeFilter}
                <button type="button" onClick={() => handleFilterChange(() => setContractTypeFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {nationalityFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                الجنسية: {nationalityFilter}
                <button type="button" onClick={() => handleFilterChange(() => setNationalityFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {genderFilter !== "all" && (
              <Badge variant="secondary" className="rounded-full gap-1 px-2.5 py-0.5">
                الجنس: {genderFilter === "male" ? "ذكر" : "أنثى"}
                <button type="button" onClick={() => handleFilterChange(() => setGenderFilter("all"))} className="cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
          </div>
        )}

        {/* Team Roster Table */}
        <div className="overflow-x-auto rounded-2xl border border-border/60">
          <table className="w-full text-xs text-start">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
              <tr>
                <th className="py-3 px-4 font-bold text-start">الموظف</th>
                <th className="py-3 px-3 font-bold text-start">المسمى والعقد</th>
                <th className="py-3 px-3 font-bold text-start">الإدارة والفرع</th>
                <th className="py-3 px-3 font-bold text-start">التواصل</th>
                <th className="py-3 px-3 font-bold text-center">الحالة</th>
                <th className="py-3 px-4 font-bold text-end">الملف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 bg-card">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-muted-foreground">
                    لا توجد نتائج مطابقة للفلاتر المحددة ضمن فريقك المباشر
                  </td>
                </tr>
              ) : (
                pageItems.map((emp) => {
                  const empBranch = getEmpBranch(emp) || "—";
                  const empDept = getEmpDept(emp) || "—";

                  return (
                    <tr
                      key={emp.id}
                      onClick={() => openProfile(emp.id)}
                      className="hover:bg-muted/35 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={emp.avatarUrl || getDefaultHrCartoonAvatar(emp.gender, emp.id)}
                            alt={emp.firstNameAr}
                            className="h-9 w-9 rounded-full border border-border/70 object-cover shrink-0 bg-muted"
                          />
                          <div className="min-w-0">
                            <span className="font-bold text-foreground hover:text-primary transition-colors block truncate">
                              {emp.firstNameAr} {emp.lastNameAr}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {emp.employeeNo} {emp.nationality ? `• ${emp.nationality}` : ""}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                            <Briefcase className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                            {emp.jobTitleAr || "—"}
                          </span>
                          <span className="text-[10px] text-muted-foreground block">
                            {emp.contractType
                              ? CONTRACT_TYPE_LABELS_AR[emp.contractType] || "دوام كامل"
                              : "دوام كامل"}
                            {emp.hireDate ? ` • التحاق: ${emp.hireDate}` : ""}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="space-y-0.5">
                          <span className="flex items-center gap-1 text-foreground font-medium">
                            <Building2 className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                            <span className="truncate max-w-[200px]">{empDept}</span>
                          </span>
                          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="truncate max-w-[200px]">{empBranch}</span>
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="space-y-0.5 text-[11px] text-muted-foreground">
                          {emp.email && (
                            <span className="flex items-center gap-1 font-mono truncate max-w-[180px]" dir="ltr">
                              <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {emp.email}
                            </span>
                          )}
                          {emp.phone && (
                            <span className="flex items-center gap-1 font-mono" dir="ltr">
                              <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {emp.phone}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center">
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[10px] font-bold ${
                            emp.status === "on_leave"
                              ? "bg-amber-500/10 text-amber-700 border-amber-300"
                              : emp.status === "probation"
                                ? "bg-sky-500/10 text-sky-700 border-sky-300"
                                : "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                          }`}
                        >
                          {emp.status === "on_leave"
                            ? "في إجازة"
                            : emp.status === "probation"
                              ? "فترة تجربة"
                              : "نشط"}
                        </Badge>
                      </td>

                      <td className="py-3 px-4 text-end">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProfile(emp.id);
                          }}
                          className="h-8 rounded-full text-[11px] font-bold gap-1 px-3 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          عرض الملف
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Clean Pagination Footer */}
        {filteredReports.length > PAGE_SIZE && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <span className="text-muted-foreground font-medium">
              عرض{" "}
              <span className="font-mono font-bold text-foreground">
                {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredReports.length)}
              </span>{" "}
              من أصل{" "}
              <span className="font-mono font-bold text-foreground">{filteredReports.length}</span> موظف
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 rounded-full text-xs font-bold gap-1 px-3 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                السابق
              </Button>
              <span className="px-2.5 font-mono font-bold text-foreground">
                {safePage} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 rounded-full text-xs font-bold gap-1 px-3 cursor-pointer"
              >
                التالي
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
