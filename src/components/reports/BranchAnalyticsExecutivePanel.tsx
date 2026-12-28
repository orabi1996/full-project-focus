import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Download,
  MapPin,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { useBasicDataSetup } from "../../lib/domains/setup/basic-data-setup-store";
import {
  computeMultiBranchExecutiveAnalytics,
  type NitaqatBand,
} from "../../lib/domains/organization/branch-analytics-engine";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

const NITAQAT_BADGE_MAP: Record<NitaqatBand, { label: string; className: string }> = {
  platinum: {
    label: "بلاتيني",
    className: "bg-indigo-500/10 text-indigo-700 border-indigo-500/30",
  },
  high_green: {
    label: "أخضر مرتفع",
    className: "bg-emerald-500/10 text-emerald-700 border-emerald-500/30",
  },
  mid_green: {
    label: "أخضر متوسط",
    className: "bg-green-500/10 text-green-700 border-green-500/30",
  },
  low_green: {
    label: "أخضر منخفض",
    className: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  },
  red: {
    label: "أحمر",
    className: "bg-rose-500/10 text-rose-700 border-rose-500/30",
  },
};

export const BranchAnalyticsExecutivePanel: React.FC = () => {
  const { company, workLocations, employees, loans } = useApp();
  const { state: basicDataSetupState } = useBasicDataSetup(
    company?.id || "default",
    company?.legalNameAr,
    company?.crNumber,
  );

  const [cityFilter, setCityFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [sortBy, setSortBy] = useState<"headcount" | "cost" | "saudization" | "docs">("headcount");

  const analytics = useMemo(
    () =>
      computeMultiBranchExecutiveAnalytics({
        workLocations,
        employees,
        loans,
        basicDataSetupState,
      }),
    [workLocations, employees, loans, basicDataSetupState],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.rows
      .filter((row) => {
        if (cityFilter !== "all" && row.city !== cityFilter) return false;
        if (q) {
          return (
            row.nameAr.toLowerCase().includes(q) ||
            row.code.toLowerCase().includes(q) ||
            row.city.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "cost") return b.monthlyGrossTotal - a.monthlyGrossTotal;
        if (sortBy === "saudization") return a.saudizationPct - b.saudizationPct;
        if (sortBy === "docs") return b.expiringDocs90Days - a.expiringDocs90Days;
        return b.headcount - a.headcount;
      });
  }, [analytics.rows, cityFilter, search, sortBy]);

  const currency = company?.currency || "SAR";
  const fmtMoney = (n: number) =>
    `${Math.round(n).toLocaleString("en-US")} ${currency}`;

  const handleExportExcel = async () => {
    try {
      const XLSX = await import("xlsx");
      const headers = [
        "كود الفرع",
        "اسم الفرع / المجمع",
        "المدينة",
        "إجمالي الموظفين",
        "السعوديون",
        "المقيمون",
        "نسبة السعودة %",
        "نطاقات",
        "كتلة الرواتب الشهرية",
        "اشتراك المنشأة GOSI",
        "مشتركو GOSI الجدد (بعد 2024/07)",
        "وثائق منتهية خلال 90 يوماً",
      ];
      const rowsData = filteredRows.map((r) => [
        r.code,
        r.nameAr,
        r.city,
        r.headcount,
        r.saudiCount,
        r.expatCount,
        r.saudizationPct,
        NITAQAT_BADGE_MAP[r.nitaqatBand].label,
        r.monthlyGrossTotal,
        r.estimatedGosiEmployer,
        r.newGosiCohortCount,
        r.expiringDocs90Days,
      ]);
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rowsData]);
      ws["!cols"] = headers.map(() => ({ wch: 20 }));
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as any;
      XLSX.utils.book_append_sheet(wb, ws, "تحليل الفروع");
      XLSX.writeFile(wb, `تحليل_الفروع_${company?.legalNameAr || "المنشأة"}.xlsx`);
      toast.success("تم تصدير تقرير مقارنة الفروع بصيغة Excel بنجاح");
    } catch {
      toast.error("تعذر تصدير تقرير الفروع");
    }
  };

  return (
    <div data-testid="branch-analytics-executive-panel" dir="rtl" className="space-y-5">
      {/* Executive Header */}
      <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-black text-foreground">
                لوحة قيادة وتحليلات الفروع — {company?.legalNameAr || "المنشأة"}
              </h2>
              <Badge variant="outline" className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/20">
                {analytics.totalBranches} فرعاً مسجلاً
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              مقارنة فورية للسعودة ونطاقات، كتلة الرواتب الشهرية، شرائح GOSI (2024–2028)، وسقف القوى العاملة والوثائق المنتهية لكل فرع.
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="branch-analytics-export-btn"
          onClick={handleExportExcel}
          className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer self-start sm:self-center"
        >
          <Download className="h-3.5 w-3.5 text-primary" />
          تصدير مقارنة الفروع (Excel)
        </Button>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-border/80 bg-card p-4">
          <div className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-primary" />
            الفروع النشطة
          </div>
          <div className="text-xl font-black font-mono text-foreground mt-1">
            {analytics.activeBranchesWithStaff} / {analytics.totalBranches}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            موزعة على {analytics.cities.length} مدن ومناطق
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
          <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            السعودة الإجمالية
          </div>
          <div className="text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 mt-1">
            {analytics.overallSaudizationPct}%
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            {analytics.totalSaudi} سعودي من {analytics.totalEmployees} موظف
          </div>
        </div>

        <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-4">
          <div className="text-[11px] font-bold text-primary flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5" />
            كتلة الرواتب الشهرية
          </div>
          <div className="text-lg font-black font-mono text-foreground mt-1">
            {fmtMoney(analytics.totalMonthlyGross)}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            إجمالي الرواتب والبدلات النشطة
          </div>
        </div>

        <div className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.04] p-4">
          <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            تأمينات المنشأة (GOSI)
          </div>
          <div className="text-lg font-black font-mono text-foreground mt-1">
            {fmtMoney(analytics.totalEmployerGosi)}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            {analytics.totalNewGosiCohort} موظف ضمن شريحة التدرّج الجديدة
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            وثائق تنتهي خلال 90 يوماً
          </div>
          <div className="text-xl font-black font-mono text-amber-700 dark:text-amber-400 mt-1">
            {analytics.totalExpiringDocs90Days}
          </div>
          <div className="text-[10px] text-muted-foreground mt-0.5">
            هويات وإقامات وجوازات تتطلب متابعة
          </div>
        </div>
      </div>

      {/* City Filter Pills + Search + Sort */}
      <div className="rounded-2xl border border-border/80 bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCityFilter("all")}
            className={`rounded-full px-3 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
              cityFilter === "all"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted/30 text-muted-foreground border-border/80 hover:text-foreground"
            }`}
          >
            جميع المدن ({analytics.totalBranches})
          </button>
          {analytics.cities.map((c) => (
            <button
              key={c.city}
              type="button"
              onClick={() => setCityFilter(c.city)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold border transition-colors cursor-pointer ${
                cityFilter === c.city
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-muted/30 text-muted-foreground border-border/80 hover:text-foreground"
              }`}
            >
              {c.city} ({c.branchCount})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الفرع أو الكود أو المدينة..."
              className="w-full h-9 rounded-xl border border-border bg-background ps-9 pe-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground font-semibold">الترتيب حسب:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold"
            >
              <option value="headcount">الأعلى عدداً للموظفين</option>
              <option value="cost">الأعلى تكلفة رواتب شهرية</option>
              <option value="saudization">الأقل نسبة سعودة (للمعالجة)</option>
              <option value="docs">الأكثر وثائق قريبة الانتهاء</option>
            </select>
          </div>
        </div>
      </div>

      {/* Branches Executive Comparison Table */}
      <div className="rounded-3xl border border-border/80 bg-card overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="classera-table-head">
                <th className="py-3 px-3 text-right">الكود</th>
                <th className="py-3 px-3 text-right">الفرع / المجمع التعليمي</th>
                <th className="py-3 px-3 text-center">المدينة</th>
                <th className="py-3 px-3 text-center">الموظفون</th>
                <th className="py-3 px-3 text-center">السعودة ونطاقات</th>
                <th className="py-3 px-3 text-left">الرواتب الشهرية</th>
                <th className="py-3 px-3 text-left">تأمينات المنشأة GOSI</th>
                <th className="py-3 px-3 text-center">شريحة 2024+</th>
                <th className="py-3 px-3 text-center">تنبيهات وثائق</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-muted-foreground">
                    لا توجد فروع مطابقة لمعايير البحث الحالية.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const band = NITAQAT_BADGE_MAP[row.nitaqatBand];
                  return (
                    <tr key={row.branchId} className="hover:bg-muted/25 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-primary whitespace-nowrap">
                        {row.code}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-foreground min-w-[220px]">
                        {row.nameAr}
                      </td>
                      <td className="py-2.5 px-3 text-center text-muted-foreground whitespace-nowrap">
                        {row.city}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-black">
                        {row.headcount}
                        {row.plannedHeadcountLimit !== null && (
                          <span className="text-[10px] text-muted-foreground font-normal">
                            {" "}
                            / {row.plannedHeadcountLimit}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono font-bold">{row.saudizationPct}%</span>
                          <Badge variant="outline" className={`rounded-full text-[10px] ${band.className}`}>
                            {band.label}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono font-bold text-foreground whitespace-nowrap">
                        {fmtMoney(row.monthlyGrossTotal)}
                      </td>
                      <td className="py-2.5 px-3 text-left font-mono text-muted-foreground whitespace-nowrap">
                        {fmtMoney(row.estimatedGosiEmployer)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5 text-[10px] font-bold">
                          {row.newGosiCohortCount}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono">
                        {row.expiringDocs90Days > 0 ? (
                          <span className="rounded-full bg-amber-500/15 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                            {row.expiringDocs90Days}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
