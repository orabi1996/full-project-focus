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
} from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import { getDefaultHrCartoonAvatar } from "../../lib/utils/hr-cartoon-avatars";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

const PAGE_SIZE = 20;

export const ManagerTeamDirectoryView: React.FC = () => {
  const navigate = useNavigate();
  const {
    currentUser,
    employees,
    workLocations,
    orgUnits,
    openEmployeeProfile,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "on_leave" | "probation">("all");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [page, setPage] = useState(1);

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

  const availableBranches = useMemo(() => {
    const set = new Map<string, string>();
    for (const emp of directReports) {
      const name = emp.workLocationName || (emp.workLocationId ? locationMap.get(emp.workLocationId) : "") || "";
      if (name) set.set(name, name);
    }
    return Array.from(set.values()).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports, locationMap]);

  const availableDepartments = useMemo(() => {
    const set = new Map<string, string>();
    for (const emp of directReports) {
      const name = emp.departmentName || (emp.departmentId ? deptMap.get(emp.departmentId) : "") || "";
      if (name) set.set(name, name);
    }
    return Array.from(set.values()).sort((a, b) => a.localeCompare(b, "ar"));
  }, [directReports, deptMap]);

  const counts = useMemo(() => {
    return {
      all: directReports.length,
      active: directReports.filter((e) => e.status === "active").length,
      on_leave: directReports.filter((e) => e.status === "on_leave").length,
      probation: directReports.filter((e) => e.status === "probation").length,
    };
  }, [directReports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directReports.filter((emp) => {
      if (statusFilter !== "all" && emp.status !== statusFilter) return false;
      const empBranch =
        emp.workLocationName || (emp.workLocationId ? locationMap.get(emp.workLocationId) : "") || "";
      const empDept =
        emp.departmentName || (emp.departmentId ? deptMap.get(emp.departmentId) : "") || "";
      if (branchFilter !== "all" && empBranch !== branchFilter) return false;
      if (deptFilter !== "all" && empDept !== deptFilter) return false;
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
  }, [directReports, searchQuery, statusFilter, branchFilter, deptFilter, locationMap, deptMap]);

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

      {/* Search & Scoped Branch/Department Filters */}
      <div className="rounded-3xl border border-border/80 bg-card p-4 shadow-2xs space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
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

          <div className="md:col-span-3">
            <select
              value={deptFilter}
              onChange={(e) => handleFilterChange(() => setDeptFilter(e.target.value))}
              aria-label="تصفية حسب الإدارة"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 px-3.5 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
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
              aria-label="تصفية حسب الفرع"
              className="w-full h-9 rounded-full border border-border/80 bg-muted/30 px-3.5 text-xs font-semibold focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="all">كل الفروع ({availableBranches.length})</option>
              {availableBranches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Team Roster Table */}
        <div className="overflow-x-auto rounded-2xl border border-border/60">
          <table className="w-full text-xs text-start">
            <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
              <tr>
                <th className="py-3 px-4 font-bold text-start">الموظف</th>
                <th className="py-3 px-3 font-bold text-start">المسمى الوظيفي</th>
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
                    لا توجد نتائج مطابقة للبحث ضمن فريقك المباشر
                  </td>
                </tr>
              ) : (
                pageItems.map((emp) => {
                  const empBranch =
                    emp.workLocationName ||
                    (emp.workLocationId ? locationMap.get(emp.workLocationId) : "") ||
                    "—";
                  const empDept =
                    emp.departmentName ||
                    (emp.departmentId ? deptMap.get(emp.departmentId) : "") ||
                    "—";

                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-muted/35 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={emp.avatarUrl || getDefaultHrCartoonAvatar(emp.gender, emp.id)}
                            alt={emp.firstNameAr}
                            className="h-9 w-9 rounded-full border border-border/70 object-cover shrink-0 bg-muted"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openEmployeeProfile(emp.id)}
                              className="font-bold text-foreground hover:text-primary transition-colors text-start block truncate cursor-pointer"
                            >
                              {emp.firstNameAr} {emp.lastNameAr}
                            </button>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {emp.employeeNo}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                          <Briefcase className="h-3 w-3 text-muted-foreground shrink-0" aria-hidden="true" />
                          {emp.jobTitleAr || "—"}
                        </span>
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
                          onClick={() => openEmployeeProfile(emp.id)}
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
