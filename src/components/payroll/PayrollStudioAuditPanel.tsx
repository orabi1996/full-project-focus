import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { formatPayrollMoney } from "../../lib/business/payroll-country";
import type { PayrollStudioExecutiveAudit } from "../../lib/domains/payroll/payroll-studio-audit";

interface PayrollStudioAuditPanelProps {
  audit: PayrollStudioExecutiveAudit;
  currency: string;
}

const BRANCHES_PER_PAGE = 10;

export const PayrollStudioAuditPanel: React.FC<PayrollStudioAuditPanelProps> = ({
  audit,
  currency,
}) => {
  const [branchSearch, setBranchSearch] = useState("");
  const [branchPage, setBranchPage] = useState(1);

  const filteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return audit.branchRows;
    return audit.branchRows.filter(
      (row) =>
        row.branchNameAr.toLowerCase().includes(q) ||
        row.branchCode.toLowerCase().includes(q),
    );
  }, [audit.branchRows, branchSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredBranches.length / BRANCHES_PER_PAGE));
  const safePage = Math.min(branchPage, totalPages);
  const pageRows = useMemo(() => {
    const start = (safePage - 1) * BRANCHES_PER_PAGE;
    return filteredBranches.slice(start, start + BRANCHES_PER_PAGE);
  }, [filteredBranches, safePage]);

  const fmt = (amount: number) => formatPayrollMoney(amount, currency);

  return (
    <div
      dir="rtl"
      data-testid="payroll-studio-audit-panel"
      className="space-y-4"
    >
      {/* 1. Executive Readiness & Compliance Strip */}
      <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h4 className="text-xs font-black text-foreground">
                تدقيق الجاهزية والامتثال التنفيذي قبل الإنشاء
              </h4>
              <p className="text-[11px] text-muted-foreground">
                فحص فوري للبدلات، تدرّج التأمينات (2024–2028)، عمولات البنوك، والمادة 93 عبر{" "}
                <strong className="text-foreground font-mono">{audit.branchesCoveredCount}</strong> فرعاً
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className={`rounded-full px-3 py-1 text-xs font-black font-mono ${
              audit.readinessScorePct === 100
                ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                : "bg-amber-500/10 text-amber-700 border-amber-300"
            }`}
          >
            جاهزية المسير: {audit.readinessScorePct}%
          </Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
          {audit.readinessChecks.map((check) => (
            <div
              key={check.id}
              className={`rounded-xl border p-2.5 text-[11px] flex items-start gap-2 ${
                check.status === "ready"
                  ? "border-emerald-200/80 bg-emerald-500/5"
                  : check.status === "blocking"
                    ? "border-destructive/40 bg-destructive/5"
                    : "border-amber-300/70 bg-amber-500/5"
              }`}
            >
              {check.status === "ready" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 mt-0.5 ${
                    check.status === "blocking" ? "text-destructive" : "text-amber-600"
                  }`}
                />
              )}
              <div className="min-w-0">
                <span className="font-bold text-foreground block">{check.labelAr}</span>
                <span className="text-[10px] text-muted-foreground leading-snug block mt-0.5">
                  {check.detailAr}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 4 Executive Financial KPIs (Gross, Allowances, GOSI 2024–2028, Bank Commissions) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-bold">
            <span>إجمالي الكتلة الشهرية</span>
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <p className="text-lg font-black font-mono text-foreground tabular-nums">
            {fmt(audit.totalGross)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            أساسي <strong className="font-mono text-foreground">{fmt(audit.totalBasic)}</strong> •{" "}
            {audit.activePayableCount} موظف مستحق
            {audit.heldCount > 0 ? ` (${audit.heldCount} موقوف)` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-bold">
            <span>إجمالي البدلات والاستحقاقات</span>
            <Sparkles className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
            {fmt(audit.totalAllowances)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            سكن <strong className="font-mono">{fmt(audit.totalHousing)}</strong> • نقل{" "}
            <strong className="font-mono">{fmt(audit.totalTransport)}</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-bold">
            <span>التأمينات الاجتماعية (GOSI)</span>
            <ShieldCheck className="h-4 w-4 text-sky-600" />
          </div>
          <p className="text-lg font-black font-mono text-sky-700 dark:text-sky-400 tabular-nums">
            {fmt(audit.gosiSummary.totalCombinedGosi)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            موظف <strong className="font-mono">{fmt(audit.gosiSummary.totalEmployeeGosi)}</strong> •
            منشأة <strong className="font-mono">{fmt(audit.gosiSummary.totalEmployerGosi)}</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground font-bold">
            <span>عمولات التحويل البنكي وWPS</span>
            <Landmark className="h-4 w-4 text-violet-600" />
          </div>
          <p className="text-lg font-black font-mono text-violet-700 dark:text-violet-400 tabular-nums">
            {fmt(audit.bankCommissionsSummary.totalCompanyFee + audit.bankCommissionsSummary.wpsBatchFeesTotal)}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {audit.bankCommissionsSummary.byBank.length} بنوك سعودية • الحساب الرئيسي:{" "}
            <strong className="text-foreground">{audit.bankCommissionsSummary.primaryBankNameAr}</strong>
          </p>
        </div>
      </div>

      {/* 3. Bank Transfer Distribution Strip */}
      {audit.bankCommissionsSummary.byBank.length > 0 && (
        <div className="rounded-2xl border border-border/70 bg-card p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-black text-foreground flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5 text-primary" />
              توزيع الموظفين وعمولات التحويل حسب البنك (لائحة العمولات البنكية)
            </span>
            <span className="text-[11px] text-muted-foreground font-mono">
              {audit.bankCommissionsSummary.totalEmployeesCovered} تحويلاً بنكياً
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {audit.bankCommissionsSummary.byBank.map((b) => (
              <div
                key={`${b.bankCode}-${b.bankNameAr}`}
                className="inline-flex items-center gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-1.5 text-[11px]"
              >
                <span className="font-bold text-foreground">{b.bankNameAr}</span>
                <Badge variant="secondary" className="font-mono text-[10px] px-1.5 py-0">
                  {b.employeesCount}
                </Badge>
                <span className="text-[10px] text-muted-foreground font-mono">
                  {b.isInternalTransfer ? "داخلي" : "سريع SARIE"} • {fmt(b.totalFee)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Multi-Branch Financial Audit Table (All 40 Campuses, Paginated 10/page) */}
      <div className="rounded-2xl border border-border/80 bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h4 className="text-xs font-black text-foreground flex items-center gap-1.5">
              <Building2 className="h-4 w-4 text-primary" />
              التوزيع المالي التفصيلي حسب الفروع ({audit.branchRows.length} فرعاً)
            </h4>
            <p className="text-[11px] text-muted-foreground">
              مراجعة الرواتب، البدلات، تدرّج GOSI، والسلف لكل فرع قبل إصدار المسودة
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute right-3 top-2.5" />
            <input
              type="text"
              value={branchSearch}
              onChange={(e) => {
                setBranchSearch(e.target.value);
                setBranchPage(1);
              }}
              placeholder="ابحث باسم الفرع أو الكود..."
              className="h-8 w-full rounded-xl border border-border/80 bg-muted/40 pr-8 pl-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border/70">
          <table className="w-full text-[11px] text-right border-collapse">
            <thead className="bg-muted/60 border-b border-border/80 text-muted-foreground font-bold">
              <tr>
                <th className="py-2 px-3">الفرع / المجمع</th>
                <th className="py-2 px-2.5 text-center">الموظفون</th>
                <th className="py-2 px-2.5">الأساسي</th>
                <th className="py-2 px-2.5">البدلات</th>
                <th className="py-2 px-2.5">الإجمالي</th>
                <th className="py-2 px-2.5">GOSI موظف</th>
                <th className="py-2 px-2.5">GOSI منشأة</th>
                <th className="py-2 px-2.5">السلف</th>
                <th className="py-2 px-3">الصافي التقديري</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 font-mono">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center font-sans text-muted-foreground">
                    لا توجد فروع مطابقة لبحثك.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr key={row.branchId} className="hover:bg-muted/30">
                    <td className="py-2 px-3 font-sans">
                      <span className="font-bold text-foreground block">{row.branchNameAr}</span>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {row.branchCode} • {row.saudiCount} سعودي / {row.expatCount} مقيم
                        {row.new1445Count > 0 ? ` • ${row.new1445Count} تدرج 1445هـ` : ""}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-center font-bold text-foreground">
                      {row.employeesCount}
                    </td>
                    <td className="py-2 px-2.5 text-foreground">{fmt(row.totalBasic)}</td>
                    <td className="py-2 px-2.5 text-emerald-700 dark:text-emerald-400">
                      {fmt(row.totalAllowances)}
                    </td>
                    <td className="py-2 px-2.5 font-bold text-foreground">{fmt(row.totalGross)}</td>
                    <td className="py-2 px-2.5 text-rose-700 dark:text-rose-400">
                      {fmt(row.totalEmployeeGosi)}
                    </td>
                    <td className="py-2 px-2.5 text-sky-700 dark:text-sky-400">
                      {fmt(row.totalEmployerGosi)}
                    </td>
                    <td className="py-2 px-2.5 text-amber-700 dark:text-amber-400">
                      {fmt(row.totalLoanInstallments)}
                    </td>
                    <td className="py-2 px-3 font-black text-emerald-700 dark:text-emerald-400">
                      {fmt(row.estimatedNet)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-muted-foreground font-mono">
              صفحة {safePage} من {totalPages} ({filteredBranches.length} فرعاً)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setBranchPage((p) => Math.max(1, p - 1))}
                className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                السابق
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setBranchPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 rounded-lg px-2.5 text-[11px] font-bold gap-1 cursor-pointer"
              >
                التالي
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
