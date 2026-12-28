import React, { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronUp,
  Landmark,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { Employee } from "../../types";
import type { BasicDataSetupState } from "../../lib/domains/setup/basic-data-setup-store";
import {
  evaluatePayrollBankCommissions,
  evaluatePayrollGosiSummary,
  evaluatePayrollRegulationsSummary,
} from "../../lib/domains/payroll/regulations-payroll-bridge";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

interface PayrollRegulationsLiveCardProps {
  employees: readonly Employee[];
  basicDataSetupState: BasicDataSetupState;
  payrollDateIso: string;
  currency?: string;
}

export const PayrollRegulationsLiveCard: React.FC<PayrollRegulationsLiveCardProps> = ({
  employees,
  basicDataSetupState,
  payrollDateIso,
  currency = "SAR",
}) => {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  const gosiSummary = useMemo(
    () =>
      evaluatePayrollGosiSummary(
        employees,
        basicDataSetupState.gosiSchedule,
        payrollDateIso,
      ),
    [employees, basicDataSetupState.gosiSchedule, payrollDateIso],
  );

  const primaryDisbursementBankName = useMemo(
    () =>
      basicDataSetupState.basicLookups?.banks?.find((b) => b.isPayrollDisbursementBank)?.nameAr ||
      basicDataSetupState.bankCommissions?.[0]?.bankNameAr ||
      "مصرف الراجحي",
    [basicDataSetupState.basicLookups?.banks, basicDataSetupState.bankCommissions],
  );

  const bankSummary = useMemo(
    () =>
      evaluatePayrollBankCommissions(
        employees,
        basicDataSetupState.bankCommissions,
        primaryDisbursementBankName,
      ),
    [employees, basicDataSetupState.bankCommissions, primaryDisbursementBankName],
  );

  const regCoverage = useMemo(
    () => evaluatePayrollRegulationsSummary(basicDataSetupState),
    [basicDataSetupState],
  );

  const fmt = (n: number) =>
    `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

  return (
    <section
      data-testid="payroll-regulations-live-bridge"
      dir="rtl"
      className="rounded-3xl border border-primary/20 bg-card p-4 sm:p-5 shadow-2xs space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Scale className="h-4.5 w-4.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-black text-foreground">
                الربط الحي مع «تهيئة اللوائح» (GOSI 2024–2028 · العمولات البنكية · الاستحقاقات والاستقطاعات)
              </h3>
              <Badge
                variant="outline"
                className="rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
              >
                متصل لحظياً • {gosiSummary.activeEmployeesCount} موظف مشمول
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              تاريخ الاحتساب المرجعي: <span className="font-mono font-bold">{gosiSummary.payrollDateIso}</span>
              {gosiSummary.nextStepDate && (
                <>
                  {" "}· التدرّج القادم للتأمينات تلقائياً في{" "}
                  <span className="font-mono font-bold text-primary">{gosiSummary.nextStepDate}</span>{" "}
                  ({gosiSummary.nextStepEmployeeRate}% للمشترك الجديد)
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              navigate({
                to: "/regulations-setup" as never,
                search: { screen: "deductions_regulation" } as never,
              })
            }
            className="rounded-full text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
            تدرّج GOSI
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              navigate({
                to: "/regulations-setup" as never,
                search: { screen: "bank_commissions_setup" } as never,
              })
            }
            className="rounded-full text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
          >
            <Landmark className="h-3.5 w-3.5 text-primary" />
            العمولات البنكية
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-testid="payroll-regulations-expand-btn"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-full text-[11px] font-bold h-8 px-3 gap-1 cursor-pointer"
          >
            {expanded ? "إخفاء التفاصيل" : "تفصيل البنوك والشرائح"}
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* 3 Compact Live KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* 1. GOSI 2024-2028 */}
        <div
          data-testid="payroll-live-gosi-card"
          className="rounded-2xl border border-border/80 bg-muted/20 p-3.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              التأمينات الاجتماعية GOSI المقدّرة
            </span>
            <Badge variant="outline" className="text-[10px] font-mono rounded-full">
              {gosiSummary.activeNewTierEmployeeRate}% / {gosiSummary.activeNewTierEmployerRate}%
            </Badge>
          </div>
          <div className="text-base font-black font-mono text-foreground">
            {fmt(gosiSummary.totalCombinedGosi)}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>حصة الموظفين: <strong className="font-mono text-foreground">{fmt(gosiSummary.totalEmployeeGosi)}</strong></span>
            <span>حصة المنشأة: <strong className="font-mono text-foreground">{fmt(gosiSummary.totalEmployerGosi)}</strong></span>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] font-bold">
            <span className="rounded-full bg-emerald-500/10 text-emerald-700 px-2 py-0.5">
              قدامى (9.75%): {gosiSummary.legacySaudiCount}
            </span>
            <span className="rounded-full bg-primary/10 text-primary px-2 py-0.5">
              جدد بعد 2024/07 ({gosiSummary.activeNewTierEmployeeRate}%): {gosiSummary.newSaudiCount}
            </span>
            <span className="rounded-full bg-slate-500/10 text-slate-700 dark:text-slate-300 px-2 py-0.5">
              مقيمون (2%): {gosiSummary.nonSaudiCount}
            </span>
          </div>
        </div>

        {/* 2. Bank Transfer & WPS Commissions */}
        <div
          data-testid="payroll-live-bank-commissions-card"
          className="rounded-2xl border border-border/80 bg-muted/20 p-3.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5 text-sky-600" />
              عمولات التحويل البنكي (WPS)
            </span>
            <Badge variant="outline" className="text-[10px] font-bold rounded-full">
              {bankSummary.byBank.length} بنوك
            </Badge>
          </div>
          <div className="text-base font-black font-mono text-foreground">
            {fmt(bankSummary.totalCombinedFee)}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>تتحملها المنشأة: <strong className="font-mono text-foreground">{fmt(bankSummary.totalCompanyFee)}</strong></span>
            <span>على الموظف: <strong className="font-mono text-foreground">{fmt(bankSummary.totalEmployeeFee)}</strong></span>
          </div>
          <div className="text-[10px] text-muted-foreground pt-1">
            البنك الرئيسي للمنشأة: <strong className="text-foreground">{bankSummary.primaryBankNameAr}</strong> (تحويل داخلي مجاني/مخفض)
          </div>
        </div>

        {/* 3. Earnings & Deductions Regulation Coverage */}
        <div
          data-testid="payroll-live-regulations-coverage-card"
          className="rounded-2xl border border-border/80 bg-muted/20 p-3.5 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5 text-emerald-600" />
              تغطية لوائح الاستحقاق والاستقطاع
            </span>
            <Badge variant="outline" className="text-[10px] font-bold rounded-full bg-emerald-500/10 text-emerald-700 border-emerald-500/30">
              المادة 93 (50%) مفعّلة
            </Badge>
          </div>
          <div className="text-base font-black font-mono text-foreground">
            {regCoverage.activeEarningsCount} استحقاق · {regCoverage.activeDeductionsCount} استقطاع
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>خاضع لـ GOSI: <strong className="text-foreground">{regCoverage.gosiTaxableEarningsCount}</strong></span>
            <span>داخل في EOSB: <strong className="text-foreground">{regCoverage.eosbIncludedEarningsCount}</strong></span>
            <span>مربوط محاسبياً (GL): <strong className="text-foreground">{regCoverage.glLinkedRegulationsCount}</strong></span>
          </div>
          <div className="text-[10px] text-muted-foreground pt-1">
            بنود محمية بسقف الاستقطاع النظامي (50%): <strong className="text-foreground">{regCoverage.article93CappedDeductionsCount}</strong>
          </div>
        </div>
      </div>

      {/* Expandable Bank Breakdown Table */}
      {expanded && bankSummary.byBank.length > 0 && (
        <div className="rounded-2xl border border-border/80 overflow-hidden bg-background">
          <div className="px-4 py-2.5 bg-muted/35 border-b border-border/60 flex items-center justify-between text-xs font-bold">
            <span>توزيع رواتب الموظفين وعمولات التحويل حسب البنك (WPS)</span>
            <span className="text-muted-foreground font-mono">
              {bankSummary.totalEmployeesCovered} موظف
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/60 bg-muted/20 text-muted-foreground">
                  <th className="py-2 px-3 text-right font-bold">البنك</th>
                  <th className="py-2 px-3 text-center font-bold">نوع التحويل</th>
                  <th className="py-2 px-3 text-center font-bold">عدد الموظفين</th>
                  <th className="py-2 px-3 text-center font-bold">العمولة / موظف</th>
                  <th className="py-2 px-3 text-center font-bold">الجهة المتحملة</th>
                  <th className="py-2 px-3 text-left font-bold">إجمالي العمولة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {bankSummary.byBank.map((row) => (
                  <tr key={`${row.bankCode}-${row.bankNameAr}`} className="hover:bg-muted/20">
                    <td className="py-2 px-3 font-bold text-foreground">
                      {row.bankNameAr}{" "}
                      <span className="text-[10px] font-mono text-muted-foreground">
                        ({row.bankCode})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <Badge
                        variant="outline"
                        className={`text-[10px] rounded-full ${
                          row.isInternalTransfer
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                            : "bg-sky-500/10 text-sky-700 border-sky-500/30"
                        }`}
                      >
                        {row.isInternalTransfer ? "تحويل داخلي" : "تحويل محلي (سريع/WPS)"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold">
                      {row.employeesCount}
                    </td>
                    <td className="py-2 px-3 text-center font-mono">
                      {fmt(row.feePerEmployee)}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {row.feeBearer === "company"
                        ? "المنشأة"
                        : row.feeBearer === "employee"
                          ? "الموظف"
                          : "مناصفة"}
                    </td>
                    <td className="py-2 px-3 text-left font-mono font-bold text-foreground">
                      {fmt(row.totalFee)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
