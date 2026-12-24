import React, { useMemo, useRef, useState } from "react";
import { Building2, Download, FileBarChart, Printer, Search, ShieldCheck, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../lib/auth/AuthContext";
import { useApp } from "../../lib/context/AppContext";
import { usePayroll } from "../../lib/domains/payroll";
import { useEmployees } from "../../lib/domains/employees";
import { usePayrollRunEmployees } from "../../lib/data/payroll-repository";
import { formatPayrollMoney } from "../../lib/business/payroll-country";
import { exportToCSV } from "../../lib/utils/export-helpers";
import { buildPrintTitle, renderPrintDocument } from "../../lib/utils/print-window";
import type { Employee, EmployeePayrollDetail } from "../../types";
import { AppLogo } from "../common/AppLogo";
import { PayrollDistributionPanel } from "../payroll/PayrollDistributionPanel";
import { MonthlyReportsPanel } from "../payroll/MonthlyReportsPanel";
import { PayrollReconciliationPanel } from "../payroll/PayrollReconciliationPanel";
import { SettlementNotificationsPanel } from "../payroll/SettlementNotificationsPanel";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";

const PAYROLL_REPORT_ROLES = ["super_admin", "org_admin", "hr_manager", "payroll_officer", "finance_officer"];

const PAYSLIP_PRINT_CSS = `
@page {
  size: A4 portrait;
  margin: 12mm;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
html, body {
  margin: 0;
  padding: 0;
  background: #ffffff;
  color: #0f172a;
  direction: rtl;
  font-family: "Inter", "Readex Pro", "Segoe UI", Tahoma, Arial, system-ui, sans-serif; font-variant-numeric: tabular-nums;
  font-size: 12px;
  line-height: 1.6;
}
h1, h2, h3, .psl-company-ar, .psl-title {
  font-family: "Inter", "Readex Pro", sans-serif;
}
.psl-sheet {
  width: 100%;
  max-width: 190mm;
  margin: 0 auto;
  padding: 18px 20px;
  background: #ffffff;
  color: #0f172a;
}
.psl-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 2px solid #0f172a;
  padding-bottom: 12px;
  margin-bottom: 14px;
}
.psl-brand {
  display: flex;
  align-items: center;
  gap: 12px;
}
.psl-logo {
  display: inline-flex;
  align-items: center;
}
.psl-logo img,
.psl-logo svg {
  width: 38px;
  height: 38px;
  object-fit: contain;
}
.psl-company-ar {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
  color: #0f172a;
}
.psl-company-en {
  margin: 1px 0 0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
  direction: ltr;
  text-align: right;
}
.psl-cr {
  margin: 2px 0 0;
  font-size: 10.5px;
  color: #475569;
}
.psl-meta {
  text-align: left;
  font-size: 11px;
  line-height: 1.6;
  color: #334155;
  white-space: nowrap;
}
.psl-meta-ref {
  margin: 0;
  font-weight: 800;
  color: #0f172a;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.psl-title-banner {
  text-align: center;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-top: 2px solid #0f172a;
  border-bottom: 2px solid #0f172a;
  background: #f8fafc;
}
.psl-title-main {
  margin: 0;
  font-size: 15px;
  font-weight: 900;
  color: #0f172a;
}
.psl-title-sub {
  margin: 3px 0 0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.psl-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 16px;
  padding: 11px 13px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  background: #f8fafc;
  margin-bottom: 14px;
}
.psl-field {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.psl-field-label {
  font-size: 10px;
  font-weight: 600;
  color: #64748b;
}
.psl-field-value {
  font-size: 12px;
  font-weight: 700;
  color: #0f172a;
}
.psl-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.psl-tables-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}
.psl-section-title {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 800;
  color: #0f172a;
}
.psl-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11.5px;
}
.psl-table th,
.psl-table td {
  border: 1px solid #cbd5e1;
  padding: 6px 9px;
  text-align: right;
}
.psl-table thead th {
  background: #f1f5f9;
  font-weight: 800;
  color: #0f172a;
}
.psl-col-amount {
  text-align: left !important;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
}
.psl-row-positive .psl-col-amount {
  color: #047857;
}
.psl-row-deduction .psl-col-amount {
  color: #b91c1c;
}
.psl-row-subtotal {
  background: #f8fafc;
  font-weight: 800;
}
.psl-net-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 10px;
  background: #0f172a;
  color: #ffffff;
  margin-bottom: 12px;
}
.psl-net-label {
  font-size: 13px;
  font-weight: 800;
}
.psl-net-sub {
  font-size: 10.5px;
  color: #cbd5e1;
  margin-top: 2px;
}
.psl-net-value {
  font-size: 18px;
  font-weight: 900;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.psl-employer-note {
  padding: 8px 12px;
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  background: #f8fafc;
  font-size: 10.5px;
  color: #475569;
  margin-bottom: 14px;
}
.psl-signatures {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 2px solid #0f172a;
  page-break-inside: avoid;
}
.psl-sig-box {
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 10px;
  text-align: center;
  min-height: 104px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #ffffff;
}
.psl-sig-role {
  font-size: 11px;
  font-weight: 800;
  color: #0f172a;
}
.psl-sig-line {
  border-bottom: 1px dashed #64748b;
  height: 28px;
  margin: 8px 6px 4px;
}
.psl-sig-caption {
  font-size: 10px;
  color: #64748b;
}
.psl-footer {
  margin-top: 12px;
  padding-top: 8px;
  border-top: 1px solid #e2e8f0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 10px;
  color: #64748b;
}
.psl-footer svg {
  width: 13px;
  height: 13px;
}
@media print {
  .psl-sheet {
    padding: 0;
    max-width: none;
  }
}
`;

export function computeRealOtherAllowances(row: {
  grossSalary?: number;
  basicSalary?: number;
  housingAllowance?: number;
  transportAllowance?: number;
  overtimeAmount?: number;
  bonusAmount?: number;
  otherAllowances?: number;
}): number {
  if (
    typeof row.otherAllowances === "number" &&
    Number.isFinite(row.otherAllowances) &&
    row.otherAllowances >= 0
  ) {
    return Math.round(row.otherAllowances * 100) / 100;
  }
  const gross = Number(row.grossSalary || 0);
  const basic = Number(row.basicSalary || 0);
  const housing = Number(row.housingAllowance || 0);
  const transport = Number(row.transportAllowance || 0);
  const overtime = Number(row.overtimeAmount || 0);
  const bonus = Number(row.bonusAmount || 0);
  const remainder = gross - basic - housing - transport - overtime - bonus;
  return remainder > 0.005 ? Math.round(remainder * 100) / 100 : 0;
}

export const PayrollReportsPanel: React.FC = () => {
  const { session, isDemo } = useAuth();
  const { currentRole, orgUnits, company } = useApp();
  const { payrollRuns, isLoading } = usePayroll();
  const { employees } = useEmployees();
  const canViewPayroll = PAYROLL_REPORT_ROLES.includes(currentRole);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [search, setSearch] = useState("");
  const [reportTab, setReportTab] = useState("details");
  const [selectedPayslip, setSelectedPayslip] = useState<EmployeePayrollDetail | null>(null);
  const payslipSheetRef = useRef<HTMLDivElement | null>(null);
  const isLive = Boolean(session && !isDemo);

  const selectedRun = payrollRuns.find((run) => run.id === selectedRunId) || payrollRuns[0];
  const runEmployees = usePayrollRunEmployees(selectedRun?.id);

  const employeeLookup = useMemo(() => {
    const byId = new Map<string, Employee>();
    const byNo = new Map<string, Employee>();
    for (const emp of employees) {
      if (emp.id) byId.set(emp.id, emp);
      if (emp.employeeNo) byNo.set(emp.employeeNo, emp);
    }
    return { byId, byNo };
  }, [employees]);

  const details: EmployeePayrollDetail[] = useMemo(() => {
    if (!selectedRun || !isLive || !runEmployees.data) return [];
    return runEmployees.data.map((row) => {
      const emp =
        employeeLookup.byId.get(row.employeeId) ??
        employeeLookup.byNo.get(row.employeeNo);
      const otherAllowances = computeRealOtherAllowances(
        row as typeof row & { otherAllowances?: number },
      );
      const safeOtherDeductions = Math.max(
        0,
        Math.round(((row.otherDeductions || 0) - (row.incomeTax || 0)) * 100) / 100,
      );

      return {
        id: row.id,
        payrollRunId: row.payrollRunId,
        employeeId: row.employeeId,
        employeeNo: row.employeeNo || emp?.employeeNo || "",
        employeeName: row.employeeName || emp?.fullName || "",
        jobTitle: emp?.jobTitleAr || emp?.jobTitleEn || "",
        departmentName: row.departmentName || emp?.departmentName || "",
        bankName: row.bankName || emp?.bankName || "",
        iban: row.iban || emp?.iban || "",
        basicSalary: row.basicSalary,
        housingAllowance: row.housingAllowance,
        transportAllowance: row.transportAllowance,
        otherAllowances,
        overtimeHours: row.overtimeHours,
        overtimeAmount: row.overtimeAmount,
        retroAdjustments: 0,
        bonusAmount: row.bonusAmount,
        grossSalary: row.grossSalary,
        unpaidLeaveDeduction: row.unpaidLeaveDeduction,
        absenceLateDeduction: row.absenceDeduction,
        loanInstallmentDeduction: row.loanDeduction,
        gosiEmployeeDeduction: row.gosiEmployee,
        gosiEmployerContribution: row.gosiEmployer,
        otherDeductions: safeOtherDeductions,
        incomeTax: row.incomeTax,
        totalDeductions: row.totalDeductions,
        netSalary: row.netSalary,
        unpaidLeaveDays: row.unpaidLeaveDays,
        absenceDays: row.absenceDays,
      };
    });
  }, [selectedRun, isLive, runEmployees.data, employeeLookup]);

  const visibleDetails = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return details;
    return details.filter((row) =>
      row.employeeName.toLowerCase().includes(query) || row.employeeNo.toLowerCase().includes(query),
    );
  }, [details, search]);

  const currency = selectedRun?.currency || company.currency || "SAR";
  const money = (value: number) => formatPayrollMoney(value, currency);

  const exportDetails = () => {
    if (!selectedRun || !visibleDetails.length) return;
    exportToCSV(`كشف_مسير_${selectedRun.periodYear}_${selectedRun.periodMonth}`, visibleDetails.map((row) => ({
      "الرقم الوظيفي": row.employeeNo,
      "اسم الموظف": row.employeeName,
      "القسم": row.departmentName,
      "الراتب الأساسي": row.basicSalary,
      "بدل السكن": row.housingAllowance,
      "بدل النقل": row.transportAllowance,
      "بدلات أخرى": row.otherAllowances,
      "العمل الإضافي": row.overtimeAmount,
      "المكافآت": row.bonusAmount,
      "التأمينات": row.gosiEmployeeDeduction,
      "السلف والقروض": row.loanInstallmentDeduction,
      "الضريبة": row.incomeTax || 0,
      "الاستقطاعات": row.totalDeductions,
      "صافي الراتب": row.netSalary,
    })));
  };

  const selectedPeriodLabel = selectedRun
    ? `${String(selectedRun.periodMonth).padStart(2, "0")}/${selectedRun.periodYear}`
    : "--/----";

  const payslipReference = selectedPayslip
    ? `PSL-${selectedRun?.periodYear ?? "YYYY"}${String(selectedRun?.periodMonth ?? 0).padStart(2, "0")}-${selectedPayslip.employeeNo || selectedPayslip.employeeId.slice(0, 6).toUpperCase()}`
    : "";

  const payslipIssueDate = new Date().toLocaleDateString("ar-SA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const handlePrintPayslip = () => {
    const sheetNode = payslipSheetRef.current;
    if (!selectedPayslip || !sheetNode) {
      toast.error("تعذر تجهيز قسيمة الراتب للطباعة.");
      return;
    }

    const printWindow = window.open("", "_blank", "width=900,height=1150");
    if (!printWindow) {
      toast.error("يرجى السماح بالنوافذ المنبثقة لإتمام الطباعة أو حفظ قسيمة الراتب بصيغة PDF");
      return;
    }

    try {
      renderPrintDocument(printWindow.document, {
        title: buildPrintTitle(
          "قسيمة راتب",
          selectedPayslip.employeeName,
          selectedPeriodLabel,
          payslipReference,
        ),
        css: PAYSLIP_PRINT_CSS,
        body: sheetNode,
      });

      printWindow.focus();
      window.setTimeout(() => {
        try {
          printWindow.print();
        } catch {
          toast.error("تعذر فتح نافذة الطباعة التلقائية، يمكنك الطباعة مباشرة من النافذة المفتوحة.");
        }
      }, 250);
    } catch {
      printWindow.close();
      toast.error("تعذر تجهيز مستند قسيمة الراتب للطباعة.");
    }
  };

  if (!canViewPayroll) {
    return <div className="rounded-2xl border p-6 text-sm text-muted-foreground">لا تتوفر لك صلاحية عرض تقارير الرواتب.</div>;
  }

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-2 text-primary"><FileBarChart className="h-5 w-5" /></span>
          <div>
            <h2 className="font-black">تقارير الرواتب</h2>
            <p className="mt-1 text-xs text-muted-foreground">كشوف الموظفين والرواتب والتوزيع والتسويات موجودة هنا بعيدًا عن شاشة إنشاء المسير.</p>
          </div>
        </div>
        {reportTab === "details" && (
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="اختيار مسير لعرض تقريره"
              value={selectedRun?.id || ""}
              onChange={(event) => setSelectedRunId(event.target.value)}
              className="h-9 min-w-48 rounded-xl border bg-background px-3 text-xs font-semibold"
            >
              {payrollRuns.map((run) => <option key={run.id} value={run.id}>{run.periodMonth}/{run.periodYear} — {run.payrollGroupName}</option>)}
            </select>
            <Button onClick={exportDetails} disabled={!visibleDetails.length} variant="outline" size="sm" className="gap-1.5">
              <Download className="h-4 w-4" />تصدير الكشف
            </Button>
          </div>
        )}
      </div>

      <Tabs value={reportTab} onValueChange={setReportTab}>
        <TabsList className="flex h-auto flex-wrap gap-1">
          <TabsTrigger value="details">تفاصيل مسير الرواتب</TabsTrigger>
          <TabsTrigger value="distribution">التوزيع الإداري</TabsTrigger>
          <TabsTrigger value="monthly">التقارير الشهرية</TabsTrigger>
          <TabsTrigger value="reconciliation">التسويات والإشعارات</TabsTrigger>
        </TabsList>

        <TabsContent value="details" className="space-y-4 pt-3">
          {!selectedRun ? (
            <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">{isLoading ? "جارٍ تحميل المسيرات..." : "لا توجد مسيرات رواتب لعرضها."}</div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  ["الراتب الأساسي", selectedRun.totalBasicSalary],
                  ["البدلات والإضافي", selectedRun.totalAllowances + selectedRun.totalOvertimeAmount],
                  ["الاستقطاعات", selectedRun.totalDeductions],
                  ["صافي المسير", selectedRun.totalNetSalary],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-2xl border bg-card p-4">
                    <span className="text-xs font-bold text-muted-foreground">{label}</span>
                    <p className="mt-1 font-mono text-lg font-black">{money(Number(value))}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Wallet className="h-4 w-4 text-primary" />
                  {selectedRun.periodMonth}/{selectedRun.periodYear} — {selectedRun.payrollGroupName}
                  <Badge variant="outline">{details.length || selectedRun.totalEmployees} موظف</Badge>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="بحث بالاسم أو الرقم الوظيفي" className="h-9 w-full rounded-xl border bg-background pr-9 pl-3 text-xs" />
                </div>
              </div>

              {runEmployees.isError && <p role="alert" className="text-sm text-destructive">تعذر تحميل تفاصيل هذا المسير.</p>}
              {!isLive && <p className="text-xs text-muted-foreground">تفاصيل الرواتب الفعلية تظهر بعد تسجيل الدخول بحساب مخوّل.</p>}
              {runEmployees.isLoading ? <div className="rounded-xl border p-6 text-sm text-muted-foreground">جارٍ تحميل تفاصيل الموظفين...</div> :
                <div className="overflow-x-auto rounded-2xl border bg-card">
                  <table className="w-full min-w-[900px] text-right text-xs">
                    <thead className="bg-muted/50 text-muted-foreground"><tr>
                      <th className="p-3">الموظف</th><th className="p-3">القسم</th><th className="p-3">الأساسي</th><th className="p-3">البدلات</th><th className="p-3">الإضافي</th><th className="p-3">التأمينات والخصومات</th><th className="p-3">صافي الراتب</th>
                    </tr></thead>
                    <tbody className="divide-y">
                      {visibleDetails.map((row) => <tr key={row.id}>
                        <td className="p-3"><strong>{row.employeeName}</strong><span className="block text-[10px] text-muted-foreground">{row.employeeNo}</span><button type="button" onClick={() => setSelectedPayslip(row)} className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-primary"><Printer className="h-3 w-3" />عرض القسيمة</button></td>
                        <td className="p-3">{row.departmentName || "—"}</td>
                        <td className="p-3 font-mono">{money(row.basicSalary)}</td>
                        <td className="p-3 font-mono">{money(row.housingAllowance + row.transportAllowance + row.otherAllowances)}</td>
                        <td className="p-3 font-mono">{money(row.overtimeAmount)}</td>
                        <td className="p-3 font-mono">{money(row.totalDeductions)}</td>
                        <td className="p-3 font-mono font-black">{money(row.netSalary)}</td>
                      </tr>)}
                      {visibleDetails.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">{isLive ? "لا توجد تفاصيل مطابقة للبحث في هذا المسير." : "لا توجد بيانات فعلية متاحة في وضع المعاينة."}</td></tr>}
                    </tbody>
                  </table>
                </div>
              }
            </>
          )}
        </TabsContent>

        <TabsContent value="distribution" className="pt-3">
          <PayrollDistributionPanel orgUnits={orgUnits} employees={employees} details={details}
            periodLabel={selectedRun ? `${selectedRun.periodMonth}-${selectedRun.periodYear}` : "—"}
            isEstimate={!details.length} currencyCode={currency} />
        </TabsContent>
        <TabsContent value="monthly" className="pt-3"><MonthlyReportsPanel /></TabsContent>
        <TabsContent value="reconciliation" className="space-y-4 pt-3"><PayrollReconciliationPanel /><SettlementNotificationsPanel /></TabsContent>
      </Tabs>

      <Dialog open={Boolean(selectedPayslip)} onOpenChange={(open) => { if (!open) setSelectedPayslip(null); }}>
        <DialogContent
          dir="rtl"
          data-testid="executive-payslip-dialog"
          className="max-w-3xl max-h-[92vh] overflow-y-auto p-5 text-right"
        >
          <DialogHeader className="text-right space-y-1">
            <DialogTitle className="text-base font-black text-foreground">
              قسيمة الراتب — {selectedPayslip?.employeeName}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              الدورة المالية: {selectedPeriodLabel} • المرجع:{" "}
              <span className="font-mono">{payslipReference}</span>
            </DialogDescription>
          </DialogHeader>

          {selectedPayslip && (
            <div className="mt-2 rounded-2xl bg-slate-100/80 dark:bg-slate-900/60 p-3 sm:p-4">
              <div
                ref={payslipSheetRef}
                id="printable-executive-payslip-sheet"
                data-testid="executive-payslip-sheet"
                className="psl-sheet mx-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 text-slate-900 shadow-sm space-y-4 text-xs"
              >
                {/* Company Executive Letterhead */}
                <header className="psl-header flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
                  <div className="psl-brand flex items-center gap-3">
                    <div className="psl-logo shrink-0">
                      {company.logoUrl ? (
                        <img
                          src={company.logoUrl}
                          alt={company.legalNameAr || "شعار المنشأة"}
                          className="h-10 w-10 rounded-lg object-contain"
                        />
                      ) : (
                        <AppLogo variant="mark" height={38} />
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <h1 className="psl-company-ar text-sm sm:text-base font-black text-slate-900">
                        {company.legalNameAr?.trim() || "المنشأة"}
                      </h1>
                      {company.legalNameEn?.trim() && (
                        <p dir="ltr" className="psl-company-en text-[11px] font-semibold text-slate-500 text-right">
                          {company.legalNameEn}
                        </p>
                      )}
                      <p className="psl-cr text-[10.5px] font-medium text-slate-600 flex items-center gap-1.5 flex-wrap">
                        <span>Focus HRMS</span>
                        {company.crNumber && (
                          <>
                            <span>•</span>
                            <span>
                              سجل تجاري: <strong className="psl-mono font-mono">{company.crNumber}</strong>
                            </span>
                          </>
                        )}
                        {company.unifiedNumber && (
                          <>
                            <span>•</span>
                            <span>
                              الرقم الموحد: <strong className="psl-mono font-mono">{company.unifiedNumber}</strong>
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="psl-meta text-left shrink-0 space-y-0.5 text-[11px]">
                    <p className="psl-meta-ref font-mono font-bold text-slate-900">
                      المرجع: {payslipReference}
                    </p>
                    <p className="text-slate-600">الدورة: {selectedPeriodLabel}</p>
                    <p className="text-slate-600">تاريخ الإصدار: {payslipIssueDate}</p>
                  </div>
                </header>

                {/* Formal Title Banner */}
                <div className="psl-title-banner text-center py-2.5 px-4 border-y-2 border-slate-900 bg-slate-50">
                  <h2 className="psl-title-main text-sm sm:text-base font-black text-slate-900">
                    قسيمة راتب تنفيذية — Executive Payslip
                  </h2>
                  <p className="psl-title-sub text-[11px] font-semibold text-slate-600 mt-0.5">
                    {selectedRun?.payrollGroupName || "المجموعة الرئيسية"} • العملة المعتمدة: {currency}
                  </p>
                </div>

                {/* Employee & Banking Identity Grid */}
                <section>
                  <h3 className="psl-section-title text-xs font-black text-slate-900 mb-2 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                    <span>بيانات الموظف والتحويل البنكي</span>
                  </h3>
                  <div className="psl-grid grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 rounded-xl border border-slate-300 bg-slate-50/80 p-3.5">
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        اسم الموظف
                      </span>
                      <span className="psl-field-value font-bold text-slate-900">
                        {selectedPayslip.employeeName}
                      </span>
                    </div>
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        الرقم الوظيفي
                      </span>
                      <span className="psl-field-value psl-mono font-mono font-bold text-slate-900">
                        {selectedPayslip.employeeNo || "—"}
                      </span>
                    </div>
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        القسم / الإدارة
                      </span>
                      <span className="psl-field-value font-bold text-slate-900">
                        {selectedPayslip.departmentName || "—"}
                      </span>
                    </div>
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        المسمى الوظيفي
                      </span>
                      <span className="psl-field-value font-bold text-slate-900">
                        {selectedPayslip.jobTitle || "—"}
                      </span>
                    </div>
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        البنك المحوَّل إليه
                      </span>
                      <span className="psl-field-value font-bold text-slate-900">
                        {selectedPayslip.bankName || "—"}
                      </span>
                    </div>
                    <div className="psl-field">
                      <span className="psl-field-label block text-[10px] font-semibold text-slate-500">
                        رقم الآيبان (IBAN)
                      </span>
                      <span dir="ltr" className="psl-field-value psl-mono font-mono font-bold text-slate-900 text-right">
                        {selectedPayslip.iban || "—"}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Earnings & Deductions Breakdown */}
                <section className="psl-tables-grid grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Earnings Table */}
                  <div>
                    <h3 className="psl-section-title text-xs font-black text-slate-900 mb-1.5">
                      الاستحقاقات والبدلات (Earnings)
                    </h3>
                    <table className="psl-table w-full border-collapse border border-slate-300 text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-900 font-bold">
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right">البند</th>
                          <th className="psl-col-amount border border-slate-300 px-2.5 py-1.5 text-left">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="psl-row-positive">
                          <td className="border border-slate-300 px-2.5 py-1.5">الراتب الأساسي</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                            {money(selectedPayslip.basicSalary)}
                          </td>
                        </tr>
                        <tr className="psl-row-positive">
                          <td className="border border-slate-300 px-2.5 py-1.5">بدل السكن</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                            {money(selectedPayslip.housingAllowance)}
                          </td>
                        </tr>
                        <tr className="psl-row-positive">
                          <td className="border border-slate-300 px-2.5 py-1.5">بدل النقل</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                            {money(selectedPayslip.transportAllowance)}
                          </td>
                        </tr>
                        <tr className="psl-row-positive">
                          <td className="border border-slate-300 px-2.5 py-1.5">بدلات أخرى</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                            {money(selectedPayslip.otherAllowances)}
                          </td>
                        </tr>
                        <tr className="psl-row-positive">
                          <td className="border border-slate-300 px-2.5 py-1.5">
                            العمل الإضافي
                            {selectedPayslip.overtimeHours > 0 ? ` (${selectedPayslip.overtimeHours} س)` : ""}
                          </td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                            {money(selectedPayslip.overtimeAmount)}
                          </td>
                        </tr>
                        {selectedPayslip.bonusAmount > 0 && (
                          <tr className="psl-row-positive">
                            <td className="border border-slate-300 px-2.5 py-1.5">المكافآت والحوافز</td>
                            <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-emerald-700">
                              {money(selectedPayslip.bonusAmount)}
                            </td>
                          </tr>
                        )}
                        <tr className="psl-row-subtotal bg-slate-50 font-black">
                          <td className="border border-slate-300 px-2.5 py-2">إجمالي الاستحقاقات</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-2 font-mono">
                            {money(selectedPayslip.grossSalary)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Deductions Table */}
                  <div>
                    <h3 className="psl-section-title text-xs font-black text-slate-900 mb-1.5">
                      الاستقطاعات والخصومات (Deductions)
                    </h3>
                    <table className="psl-table w-full border-collapse border border-slate-300 text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-900 font-bold">
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right">البند</th>
                          <th className="psl-col-amount border border-slate-300 px-2.5 py-1.5 text-left">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="psl-row-deduction">
                          <td className="border border-slate-300 px-2.5 py-1.5">التأمينات الاجتماعية (حصة الموظف GOSI)</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                            {money(selectedPayslip.gosiEmployeeDeduction)}
                          </td>
                        </tr>
                        <tr className="psl-row-deduction">
                          <td className="border border-slate-300 px-2.5 py-1.5">أقساط السلف والقروض</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                            {money(selectedPayslip.loanInstallmentDeduction)}
                          </td>
                        </tr>
                        {selectedPayslip.unpaidLeaveDeduction > 0 && (
                          <tr className="psl-row-deduction">
                            <td className="border border-slate-300 px-2.5 py-1.5">
                              إجازة غير مدفوعة
                              {selectedPayslip.unpaidLeaveDays && selectedPayslip.unpaidLeaveDays > 0
                                ? ` (${selectedPayslip.unpaidLeaveDays} يوم)`
                                : ""}
                            </td>
                            <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                              {money(selectedPayslip.unpaidLeaveDeduction)}
                            </td>
                          </tr>
                        )}
                        {selectedPayslip.absenceLateDeduction > 0 && (
                          <tr className="psl-row-deduction">
                            <td className="border border-slate-300 px-2.5 py-1.5">
                              خصم الغياب والتأخير
                              {selectedPayslip.absenceDays && selectedPayslip.absenceDays > 0
                                ? ` (${selectedPayslip.absenceDays} يوم)`
                                : ""}
                            </td>
                            <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                              {money(selectedPayslip.absenceLateDeduction)}
                            </td>
                          </tr>
                        )}
                        {(selectedPayslip.incomeTax || 0) > 0 && (
                          <tr className="psl-row-deduction">
                            <td className="border border-slate-300 px-2.5 py-1.5">ضريبة الدخل</td>
                            <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                              {money(selectedPayslip.incomeTax || 0)}
                            </td>
                          </tr>
                        )}
                        <tr className="psl-row-deduction">
                          <td className="border border-slate-300 px-2.5 py-1.5">استقطاعات أخرى</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-rose-700">
                            {money(selectedPayslip.otherDeductions)}
                          </td>
                        </tr>
                        <tr className="psl-row-subtotal bg-slate-50 font-black">
                          <td className="border border-slate-300 px-2.5 py-2">إجمالي الاستقطاعات</td>
                          <td className="psl-col-amount border border-slate-300 px-2.5 py-2 font-mono text-rose-700">
                            {money(selectedPayslip.totalDeductions)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* Net Pay Executive Highlight Banner */}
                <div className="psl-net-banner flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white">
                  <div>
                    <p className="psl-net-label text-sm font-black">صافي الراتب المستحق للصرف</p>
                    <p className="psl-net-sub text-[10.5px] text-slate-300">
                      Net Payable Salary • يُحوَّل إلى حساب الموظف البنكي الموثق
                    </p>
                  </div>
                  <strong className="psl-net-value font-mono text-lg sm:text-xl font-black tabular-nums">
                    {money(selectedPayslip.netSalary)}
                  </strong>
                </div>

                {(selectedPayslip.gosiEmployerContribution ?? 0) > 0 && (
                  <div className="psl-employer-note rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10.5px] text-slate-600">
                    معلومة تأمينية: مساهمة صاحب العمل في التأمينات الاجتماعية (GOSI) لهذه الدورة تبلغ{" "}
                    <strong className="psl-mono font-mono text-slate-900">
                      {money(selectedPayslip.gosiEmployerContribution ?? 0)}
                    </strong>{" "}
                    ولا تُستقطع من راتب الموظف.
                  </div>
                )}

                {/* Official Stamp & Signatures Footer */}
                <section className="psl-signatures grid grid-cols-1 sm:grid-cols-3 gap-3 border-t-2 border-slate-900 pt-3.5">
                  <div className="psl-sig-box rounded-xl border border-slate-300 p-3 text-center flex flex-col justify-between min-h-[96px]">
                    <span className="psl-sig-role text-[11px] font-black text-slate-900">
                      إدارة الموارد البشرية
                    </span>
                    <div className="psl-sig-line border-b border-dashed border-slate-400 h-7 my-2" />
                    <span className="psl-sig-caption text-[10px] text-slate-500">التوقيع والاعتماد</span>
                  </div>
                  <div className="psl-sig-box rounded-xl border border-slate-300 p-3 text-center flex flex-col justify-between min-h-[96px]">
                    <span className="psl-sig-role text-[11px] font-black text-slate-900">
                      الإدارة المالية والرواتب
                    </span>
                    <div className="psl-sig-line border-b border-dashed border-slate-400 h-7 my-2" />
                    <span className="psl-sig-caption text-[10px] text-slate-500">المراجعة والصرف</span>
                  </div>
                  <div className="psl-sig-box rounded-xl border border-slate-300 p-3 text-center flex flex-col justify-between min-h-[96px]">
                    <span className="psl-sig-role text-[11px] font-black text-slate-900">
                      الختم الرسمي للمنشأة
                    </span>
                    <div className="psl-sig-line border-b border-dashed border-slate-400 h-7 my-2" />
                    <span className="psl-sig-caption text-[10px] text-slate-500">Official Company Stamp</span>
                  </div>
                </section>

                <footer className="psl-footer flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                    وثيقة راتب صادرة إلكترونياً من نظام Focus HRMS
                  </span>
                  <span className="psl-mono font-mono">{payslipReference}</span>
                </footer>
              </div>
            </div>
          )}

          <DialogFooter className="mt-4 flex flex-col-reverse sm:flex-row items-center justify-end gap-2 border-t border-border/60 pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="payslip-close-btn"
              onClick={() => setSelectedPayslip(null)}
              className="h-9 w-full sm:w-auto rounded-full px-5 text-xs font-bold gap-1.5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إغلاق</span>
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="payslip-print-pdf-btn"
              onClick={handlePrintPayslip}
              disabled={!selectedPayslip}
              className="h-9 w-full sm:w-auto rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground gap-1.5"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>طباعة / حفظ PDF</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
