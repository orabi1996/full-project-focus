import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import type {
  EmployeePayrollDetail,
  FinalSettlementRecord,
  LoanRecord,
  PayrollRun,
} from "../../../types";
import { useAuth } from "../../auth/AuthContext";
import {
  createLoanRecord,
  createSettlementRecord,
  updatePayrollRunStatusRecord,
} from "../../data/operational-repository";
import {
  usePayrollRuns,
  usePayrollGroups,
  usePayrollKpis,
  usePayrollRun as usePayrollRunRepo,
  usePayrollEmployees,
  usePayrollExceptions,
  usePayrollLoans,
  usePayrollSettlements,
  useCompanyBankAccounts,
} from "../../data/payroll-repository";
import { runPayrollServer, updatePayrollRunStatusServer } from "../../business/payroll.functions";
import {
  calculateSettlementServer,
  createSettlementServer,
  type SettlementInput,
  type SettlementCalculationPreview,
} from "../../business/settlement.functions";
import { calculateEOSB } from "../../utils/eosb-calculator";
import { executeReliableMutation, type MutationDataMode } from "../../data/reliable-mutation";
import { queryKeys } from "../../query/query-keys";
import { useBootstrapData } from "../bootstrap/use-bootstrap";
import { toast } from "sonner";

function isValidDateString(value?: string | null): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    return parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d;
  }
  return !Number.isNaN(new Date(trimmed).getTime());
}

function roundCurrency2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const scaled = Math.abs(value) * 100;
  const rounded = (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / 100) * sign;
  return rounded === 0 ? 0 : rounded;
}

export function usePayroll(filters?: Record<string, unknown>) {
  const runsQuery = usePayrollRuns(filters);
  const groupsQuery = usePayrollGroups();
  const kpisQuery = usePayrollKpis();
  const loansQuery = usePayrollLoans();
  const settlementsQuery = usePayrollSettlements();

  return {
    payrollGroups: groupsQuery.data ?? [],
    payrollRuns: runsQuery.data ?? [],
    payrollDetails: [] as EmployeePayrollDetail[],
    loans: loansQuery.data ?? [],
    settlements: settlementsQuery.data ?? [],
    kpis: kpisQuery.data ?? null,
    isLoading: runsQuery.isLoading || groupsQuery.isLoading || loansQuery.isLoading || settlementsQuery.isLoading,
    isError: runsQuery.isError || groupsQuery.isError || loansQuery.isError || settlementsQuery.isError,
    error: runsQuery.error || groupsQuery.error || loansQuery.error || settlementsQuery.error,
    refetch: () => {
      runsQuery.refetch();
      groupsQuery.refetch();
      kpisQuery.refetch();
      loansQuery.refetch();
      settlementsQuery.refetch();
    },
  };
}

export function usePayrollRun(id?: string | null) {
  const { payrollRuns, payrollDetails, isLoading, isError, error, refetch } = usePayroll();

  const run = useMemo(() => {
    if (!id) return null;
    return payrollRuns.find((r) => r.id === id) ?? null;
  }, [payrollRuns, id]);

  const details = useMemo(() => {
    if (!id) return [];
    return payrollDetails.filter((d) => d.payrollRunId === id);
  }, [payrollDetails, id]);

  return {
    run,
    data: run,
    details,
    isLoading,
    isError,
    error,
    refetch,
  };
}

export function usePayrollMutations() {
  const mode: MutationDataMode = "live";
  const queryClient = useQueryClient();

  const processPayrollRun = useCallback(
    async (
      groupId: string,
      year: number,
      month: number,
      options?: {
        companyId?: string;
        replaceAll?: boolean;
        calculationBasis?: "fixed_30_days" | "calendar_days";
        schemeOverrides?: Record<string, string>;
        registeredWages?: Record<string, number>;
        branchId?: string | null;
        branchName?: string | null;
        departmentId?: string | null;
        jobCategory?: string | null;
        periodEndDate?: string | null;
        customDaysCount?: number | null;
        periodCalculationMode?: "full_month" | "custom_end_date" | "custom_days";
        selectedEmployeeIds?: string[] | null;
        unpaidLeaveByEmployee?: Record<string, number>;
        runNotes?: string | null;
      }
    ): Promise<boolean> => {
      if (!groupId || !groupId.trim()) {
        toast.error("يرجى تحديد مجموعة الرواتب");
        return false;
      }
      if (!Number.isInteger(year) || year < 1900 || year > 2200 || !Number.isInteger(month) || month < 1 || month > 12) {
        toast.error("فترة الرواتب (الشهر أو السنة) غير صالحة");
        return false;
      }
      if (options?.periodCalculationMode === "custom_days") {
        const days = options.customDaysCount;
        if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 31) {
          toast.error("عدد الأيام المخصص يجب أن يكون عدداً صحيحاً بين 1 و 31 يوماً");
          return false;
        }
      }
      if (
        options?.periodCalculationMode === "custom_end_date" &&
        options.periodEndDate &&
        !isValidDateString(options.periodEndDate)
      ) {
        toast.error("تاريخ نهاية فترة الرواتب المخصص غير صالح");
        return false;
      }

      const selectedScopeKey = options?.branchId || "all";
      const selectedCountKey = options?.selectedEmployeeIds ? options.selectedEmployeeIds.length : "all";
      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-run-${groupId}-${year}-${month}-${selectedScopeKey}-${selectedCountKey}`,
        operation: async () => {
          const runRes = await runPayrollServer({
            data: {
              companyId: options?.companyId, replaceAll: options?.replaceAll, calculationBasis: options?.calculationBasis, schemeOverrides: options?.schemeOverrides, registeredWages: options?.registeredWages,
              payrollGroupId: groupId,
              year,
              month,
              branchId: options?.branchId,
              branchName: options?.branchName,
              departmentId: options?.departmentId,
              jobCategory: options?.jobCategory,
              periodEndDate: options?.periodEndDate,
              customDaysCount: options?.customDaysCount,
              periodCalculationMode: options?.periodCalculationMode,
              selectedEmployeeIds: options?.selectedEmployeeIds,
              unpaidLeaveByEmployee: options?.unpaidLeaveByEmployee,
              runNotes: options?.runNotes,
            },
          });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.all });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(runRes);
        },
        onCommitted: () => {
          toast.success(`تم تشغيل واحتساب مسير الرواتب بنجاح لشهر ${month}/${year}`);
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تشغيل مسير الرواتب");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const approvePayrollRun = useCallback(
    async (runId: string, note: string = ""): Promise<boolean> => {
      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-approve-${runId}`,
        operation: async () => {
          const res = await updatePayrollRunStatusServer({ data: { runId, status: "approved" as any, note } });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res);
        },
        onCommitted: () => {
          toast.success("تم اعتماد مسير الرواتب بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر اعتماد مسير الرواتب");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const lockAndConfirmPayrollRun = useCallback(
    async (runId: string): Promise<boolean> => {
      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-lock-${runId}`,
        operation: async () => {
          const res = await updatePayrollRunStatusServer({ data: { runId, status: "locked" } });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res);
        },
        onCommitted: () => {
          toast.success("تم إقفال واعتماد مسير الرواتب بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر إقفال مسير الرواتب");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const reopenPayrollRun = useCallback(
    async (runId: string, reason: string): Promise<boolean> => {
      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-reopen-${runId}`,
        operation: async () => {
          const res = await updatePayrollRunStatusServer({ data: { runId, status: "draft", reason } });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res);
        },
        onCommitted: () => {
          toast.success("تم إعادة فتح مسير الرواتب للتعديل بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر إعادة فتح مسير الرواتب");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const markPayrollAsPaid = useCallback(
    async (runId: string): Promise<boolean> => {
      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-paid-${runId}`,
        operation: async () => {
          const res = await updatePayrollRunStatusRecord(runId, "paid");
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.run(runId) });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.runs() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.kpis() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res ?? true);
        },
        onCommitted: () => {
          toast.success("تم صرف رواتب المسير وتحديث حالة الصرف بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تحديث حالة صرف المسير");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const createLoan = useCallback(
    async (payload: {
      principalAmount: number;
      monthlyInstallment: number;
      totalInstallments: number;
      reason: string;
      employeeId?: string;
    }): Promise<boolean> => {
      const empId = payload.employeeId || "";
      if (!empId) {
        toast.error("يرجى تحديد الموظف المطلوب");
        return false;
      }
      if (!Number.isFinite(payload.principalAmount) || payload.principalAmount <= 0) {
        toast.error("مبلغ السلفة الأساسي يجب أن يكون أكبر من صفر");
        return false;
      }
      if (!Number.isFinite(payload.monthlyInstallment) || payload.monthlyInstallment <= 0) {
        toast.error("قيمة القسط الشهري يجب أن تكون أكبر من صفر");
        return false;
      }
      if (!Number.isInteger(payload.totalInstallments) || payload.totalInstallments < 1) {
        toast.error("عدد الأقساط يجب أن يكون عدداً صحيحاً لا يقل عن 1");
        return false;
      }
      const safePrincipal = roundCurrency2(payload.principalAmount);
      const safeInstallment = roundCurrency2(payload.monthlyInstallment);
      if (safeInstallment > safePrincipal) {
        toast.error("قيمة القسط الشهري لا يمكن أن تتجاوز إجمالي مبلغ السلفة");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-loan-${empId}-${safePrincipal}-${payload.totalInstallments}`,
        operation: async () => {
          const res = await createLoanRecord({
            employeeId: empId,
            principalAmount: safePrincipal,
            monthlyInstallment: safeInstallment,
            totalInstallments: payload.totalInstallments,
            reason: payload.reason,
          });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res ?? true);
        },
        onCommitted: () => {
          toast.success("تم تسجيل السلفة بنجاح في النظام");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تسجيل السلفة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const calculateSettlement = useCallback(
    async (input: SettlementInput): Promise<SettlementCalculationPreview> => {
      if (!input.employeeId || !input.employeeId.trim()) {
        throw new Error("يرجى تحديد الموظف لحساب تسوية نهاية الخدمة");
      }
      if (!isValidDateString(input.terminationDate)) {
        throw new Error("تاريخ إنهاء الخدمة غير صالح");
      }
      const unpaidDays = input.unpaidLeaveDays ?? 0;
      if (!Number.isFinite(unpaidDays) || unpaidDays < 0) {
        throw new Error("أيام الإجازة بدون أجر لا يمكن أن تكون سالبة أو غير صالحة");
      }
      return (await calculateSettlementServer({
        data: { ...input, unpaidLeaveDays: unpaidDays },
      })) as unknown as SettlementCalculationPreview;
    },
    [],
  );

  const createSettlement = useCallback(
    async (payload: SettlementInput | Omit<FinalSettlementRecord, "id">): Promise<boolean> => {
      const empId = payload.employeeId;
      const termDate = payload.terminationDate;
      const sepType = ((payload as any).separationType || "contract_expiration") as SettlementInput["separationType"];
      const rawUnpaidDays = (payload as any).unpaidLeaveDays ?? 0;

      if (!empId || !empId.trim()) {
        toast.error("يرجى تحديد الموظف المطلوب للتسوية");
        return false;
      }
      if (!isValidDateString(termDate)) {
        toast.error("تاريخ إنهاء الخدمة غير صالح");
        return false;
      }
      if (typeof rawUnpaidDays !== "number" || !Number.isFinite(rawUnpaidDays) || rawUnpaidDays < 0) {
        toast.error("أيام الإجازة بدون أجر غير صالحة");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `payroll-settle-${empId}-${termDate}`,
        operation: async () => {
          const res = await createSettlementServer({
            data: {
              employeeId: empId,
              terminationDate: termDate,
              separationType: sepType,
              unpaidLeaveDays: rawUnpaidDays,
              notes: (payload as any).notes || (payload as any).eosbNotes,
              noticePeriodServed: (payload as any).noticePeriodServed ?? true,
              assetClearanceComplete: (payload as any).assetClearanceComplete ?? false,
            },
          });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.settlements() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.payroll.loans() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all });
          return Boolean(res);
        },
        onCommitted: () => {
          toast.success("تم اعتماد وإنشاء تسوية نهاية الخدمة بنجاح في النظام");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر حفظ تسوية نهاية الخدمة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  return {
    processPayrollRun,
    approvePayrollRun,
    lockAndConfirmPayrollRun,
    reopenPayrollRun,
    markPayrollAsPaid,
    createLoan,
    calculateSettlement,
    createSettlement,
  };
}
