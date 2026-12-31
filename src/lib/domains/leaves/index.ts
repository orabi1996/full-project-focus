import { sessionRequests } from "../../data/session-requests";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { EmployeeLeaveBalance, LeaveTypePolicy, TeamLeaveCalendarItem } from "../../../types";
import { useAuth } from "../../auth/AuthContext";
import {
  submitLeaveRequestRecord,
  resubmitLeaveRequestRecord,
  decideLeaveRequestRecord,
  fetchMyLeaveBalancesRecord,
  fetchCompanyLeaveBalancesRecord,
  fetchTeamLeaveCalendarRecord,
  normalizeLeaveTypeName,
  createLeaveTypeRecord,
  updateLeaveTypeRecord,
  archiveLeaveTypeRecord,
  deduplicateLeaveTypesRecord,
  type CreateLeaveTypeInput,
  type UpdateLeaveTypeInput,
  adjustLeaveBalanceRecord,
  initializeCompanyLeaveBalancesRecord,
  runLeaveAccrualRecord,
  runLeaveCarryoverRecord,
  runLeaveCarryoverExpiryRecord,
  uploadLeaveAttachmentRecord,
  cleanupStagedLeaveAttachmentRecord,
} from "../../data/operational-repository";
import { executeReliableMutation, type MutationDataMode } from "../../data/reliable-mutation";
import { queryKeys } from "../../query/query-keys";
import { useBootstrapData } from "../bootstrap/use-bootstrap";
import { toast } from "sonner";
import type { InitializeCompanyLeaveBalancesResult } from "./leave-balance-initializer";
export {
  buildCompanyLeaveInitPreview,
  computeEmployeeLeaveEntitlementPlan,
  findPrimaryAnnualLeaveBalance,
  isAnnualLeaveBalanceRow,
  isEducationalStaffRole,
  type CompanyLeaveInitPreview,
  type EmployeeEntitlementPlan,
  type InitializeCompanyLeaveBalancesResult,
  type LeaveBalanceInitEmployeeInput,
  type LeaveBalanceInitOptions,
  type ResolvedAnnualLeaveTier,
  type StatutoryLeaveGrant,
} from "./leave-balance-initializer";

function isValidCalendarYear(year?: number): year is number {
  return typeof year === "number" && Number.isInteger(year) && year >= 1900 && year <= 2200;
}

function parseStrictDate(dateStr?: string | null): Date | null {
  if (typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
      return null;
    }
    return parsed;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function roundLeaveDays(days: number): number {
  if (!Number.isFinite(days)) return 0;
  const sign = days < 0 ? -1 : 1;
  const scaled = Math.abs(days) * 100;
  const rounded = (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / 100) * sign;
  return rounded === 0 ? 0 : rounded;
}

export function useMyLeaveBalances(year?: number, employeeId?: string) {
  const { session } = useAuth();
  const targetYear = isValidCalendarYear(year) ? year : new Date().getFullYear();

  const query = useQuery({
    queryKey: queryKeys.leaves.myBalances(targetYear),
    queryFn: () => fetchMyLeaveBalancesRecord(targetYear, employeeId),
    enabled: Boolean(session),
    staleTime: 60 * 1000,
  });

  return {
    balances: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useCompanyLeaveBalances(
  year?: number,
  departmentId?: string,
  options?: { enabled?: boolean },
) {
  const { session } = useAuth();
  const companyId = useBootstrapData().company?.id;
  const targetYear = isValidCalendarYear(year) ? year : new Date().getFullYear();

  const query = useQuery({
    queryKey: [...queryKeys.leaves.adminBalances({ year: targetYear, departmentId }), companyId],
    queryFn: () => fetchCompanyLeaveBalancesRecord(targetYear, departmentId, companyId),
    enabled: Boolean(session) && (options?.enabled ?? true),
    staleTime: 60 * 1000,
  });

  return {
    balances: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useMyLeaveRequests(year?: number) {
  const { session } = useAuth();
  const targetYear = isValidCalendarYear(year) ? year : new Date().getFullYear();

  const query = useQuery({
    queryKey: ["my-leave-requests", targetYear, session?.user.id],
    queryFn: async () => (await sessionRequests(session!.user.id, "leave", {}, targetYear)).data,
    enabled: Boolean(session),
    staleTime: 60 * 1000,
  });

  return {
    requests: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useLeaveTypes() {
  const bootstrap = useBootstrapData();

  const leaveTypes = ((bootstrap.leaveTypes as LeaveTypePolicy[]) ?? []).filter(
    (lt) => lt.status !== "inactive",
  );

  return {
    leaveTypes,
    isLoading: bootstrap.isLoading,
    isError: bootstrap.isError,
    error: queryError(bootstrap),
    refetch: bootstrap.refreshCoreData,
  };
}

function queryError(bootstrap: { isError: boolean; error: unknown }) {
  return bootstrap.isError ? bootstrap.error : null;
}

export function useLeaveTeamCalendar(
  startDate: string,
  endDate: string,
  departmentId?: string,
) {
  const { session } = useAuth();
  const parsedStart = parseStrictDate(startDate);
  const parsedEnd = parseStrictDate(endDate);
  const hasValidRange = Boolean(parsedStart && parsedEnd && parsedStart.getTime() <= parsedEnd.getTime());

  const query = useQuery({
    queryKey: queryKeys.leaves.teamCalendar({ startDate, endDate, departmentId }),
    queryFn: () => fetchTeamLeaveCalendarRecord(startDate, endDate, departmentId),
    enabled: Boolean(session && hasValidRange),
    staleTime: 60 * 1000,
  });

  return {
    calendarItems: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useLeaves() {
  const bootstrap = useBootstrapData();

  return {
    leaveTypes: ((bootstrap.leaveTypes as LeaveTypePolicy[]) ?? []).filter(
      (lt) => lt.status !== "inactive",
    ),
    leaveBalances: bootstrap.leaveBalances ?? [],
    isLoading: bootstrap.isLoading,
    isError: bootstrap.isError,
    error: bootstrap.error,
    refetch: bootstrap.refreshCoreData,
  };
}

export function useLeaveMutations() {
  const mode: MutationDataMode = "live";
  const queryClient = useQueryClient();

  const invalidateLeaveTypeQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.leaves.types() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
    ]);
    await queryClient.refetchQueries({
      queryKey: queryKeys.bootstrap.operational(),
      type: "active",
    });
  }, [queryClient]);

  const applyLeave = useCallback(
    async (
      payload: {
        leaveTypeId: string;
        startDate: string;
        endDate: string;
        isHalfDay?: boolean;
        halfDayPeriod?: "first_half" | "second_half";
        reason: string;
        replacementEmployeeId?: string;
        emergencyPhone?: string;
        attachmentFileId?: string;
        totalDays?: number;
      },
      employeeId?: string,
    ): Promise<boolean> => {
      if (!payload.leaveTypeId || !payload.leaveTypeId.trim()) {
        toast.error("يرجى اختيار نوع الإجازة");
        return false;
      }
      const parsedStart = parseStrictDate(payload.startDate);
      const parsedEnd = parseStrictDate(payload.endDate);
      if (!parsedStart || !parsedEnd) {
        toast.error("تاريخ بداية أو نهاية الإجازة غير صالح");
        return false;
      }
      if (parsedEnd.getTime() < parsedStart.getTime()) {
        toast.error("تاريخ نهاية الإجازة لا يمكن أن يكون قبل تاريخ البداية");
        return false;
      }
      if (payload.isHalfDay && payload.startDate !== payload.endDate) {
        toast.error("إجازة نصف اليوم يجب أن تكون لتاريخ يوم واحد فقط");
        return false;
      }
      if (payload.totalDays !== undefined && (!Number.isFinite(payload.totalDays) || payload.totalDays <= 0)) {
        toast.error("عدد أيام الإجازة غير صالح");
        return false;
      }

      const empId = employeeId || "";

      const result = await executeReliableMutation({
        mode,
        mutationKey: `apply-leave-${empId}-${payload.startDate}-${payload.leaveTypeId}`,
        operation: async () => {
          await submitLeaveRequestRecord({
            leaveTypeId: payload.leaveTypeId,
            startDate: payload.startDate,
            endDate: payload.endDate,
            isHalfDay: payload.isHalfDay,
            halfDayPeriod: payload.halfDayPeriod,
            reason: payload.reason,
            replacementEmployeeId: payload.replacementEmployeeId,
            emergencyPhone: payload.emergencyPhone,
            attachmentFileId: payload.attachmentFileId,
            targetEmployeeId: employeeId,
          });
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          await queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all });
          return true;
        },
        onCommitted: () => {
          toast.success("تم تقديم طلب الإجازة وحجز الرصيد بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تقديم طلب الإجازة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const resubmitLeave = useCallback(
    async (payload: {
      requestId: string;
      startDate: string;
      endDate: string;
      isHalfDay?: boolean;
      halfDayPeriod?: "first_half" | "second_half";
      reason: string;
      replacementEmployeeId?: string;
      emergencyPhone?: string;
      attachmentFileId?: string;
    }): Promise<boolean> => {
      if (!payload.requestId || !payload.requestId.trim()) {
        toast.error("معرّف طلب الإجازة غير صالح");
        return false;
      }
      const parsedStart = parseStrictDate(payload.startDate);
      const parsedEnd = parseStrictDate(payload.endDate);
      if (!parsedStart || !parsedEnd || parsedEnd.getTime() < parsedStart.getTime()) {
        toast.error("نطاق تواريخ الإجازة غير صالح");
        return false;
      }
      if (payload.isHalfDay && payload.startDate !== payload.endDate) {
        toast.error("إجازة نصف اليوم يجب أن تكون لتاريخ يوم واحد فقط");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `resubmit-leave-${payload.requestId}`,
        operation: async () => {
          await resubmitLeaveRequestRecord(payload);
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          await queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all });
          return true;
        },
        demoOperation: () => {
          return true;
        },
        onCommitted: () => {
          toast.success("تم إعادة تقديم طلب الإجازة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر إعادة تقديم طلب الإجازة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const decideLeave = useCallback(
    async (
      requestId: string,
      decision: "approved" | "rejected" | "returned" | "withdrawn",
      note?: string,
    ): Promise<boolean> => {
      const result = await executeReliableMutation({
        mode,
        mutationKey: `decide-leave-${requestId}-${decision}`,
        operation: async () => {
          await decideLeaveRequestRecord(requestId, decision, note);
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          await queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all });
          return true;
        },
        demoOperation: () => {
          return true;
        },
        onCommitted: () => {
          const label =
            decision === "approved"
              ? "تمت الموافقة على الإجازة وتسوية الرصيد بنجاح"
              : decision === "rejected"
              ? "تم رفض الإجازة وإلغاء حجز الرصيد"
              : "تم تحديث حالة طلب الإجازة بنجاح";
          toast.success(label);
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر معالجة قرار الإجازة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const addLeaveType = useCallback(
    async (input: CreateLeaveTypeInput): Promise<boolean> => {
      if (!input.nameAr || !input.nameAr.trim()) {
        toast.error("اسم نوع الإجازة مطلوب");
        return false;
      }
      if (!Number.isFinite(input.maxDaysPerYear) || input.maxDaysPerYear < 0) {
        toast.error("الحد الأقصى لأيام الإجازة سنوياً يجب ألا يقل عن صفر");
        return false;
      }
      if (!Number.isFinite(input.carryoverLimitDays) || input.carryoverLimitDays < 0) {
        toast.error("حد ترحيل أيام الإجازة يجب ألا يقل عن صفر");
        return false;
      }
      if (!Number.isFinite(input.carryoverExpiryMonths) || input.carryoverExpiryMonths < 0) {
        toast.error("مدة صلاحية الرصيد المرحّل يجب ألا تقل عن صفر");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `add-leave-type-${normalizeLeaveTypeName(input.nameAr)}`,
        operation: async () => {
          await createLeaveTypeRecord(input);
          await invalidateLeaveTypeQueries();
          return true;
        },
        onCommitted: () => {
          toast.success("تم إضافة نوع وسياسة الإجازة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر إضافة نوع الإجازة");
        },
      });

      return result.ok;
    },
    [mode, invalidateLeaveTypeQueries],
  );

  const updateLeaveType = useCallback(
    async (id: string, input: UpdateLeaveTypeInput): Promise<boolean> => {
      if (!id || !id.trim()) {
        toast.error("معرّف نوع الإجازة غير صالح");
        return false;
      }
      if (!input.nameAr || !input.nameAr.trim()) {
        toast.error("اسم نوع الإجازة مطلوب");
        return false;
      }
      if (!Number.isFinite(input.maxDaysPerYear) || input.maxDaysPerYear < 0) {
        toast.error("الحد الأقصى لأيام الإجازة سنوياً يجب ألا يقل عن صفر");
        return false;
      }
      if (!Number.isFinite(input.carryoverLimitDays) || input.carryoverLimitDays < 0) {
        toast.error("حد ترحيل أيام الإجازة يجب ألا يقل عن صفر");
        return false;
      }
      if (!Number.isFinite(input.carryoverExpiryMonths) || input.carryoverExpiryMonths < 0) {
        toast.error("مدة صلاحية الرصيد المرحّل يجب ألا تقل عن صفر");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `update-leave-type-${id}`,
        operation: async () => {
          await updateLeaveTypeRecord(id, input);
          await invalidateLeaveTypeQueries();
          return true;
        },
        onCommitted: () => {
          toast.success("تم تحديث نوع وسياسة الإجازة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تحديث نوع الإجازة");
        },
      });

      return result.ok;
    },
    [mode, invalidateLeaveTypeQueries],
  );

  const archiveLeaveType = useCallback(
    async (id: string): Promise<boolean> => {
      if (!id || !id.trim()) {
        toast.error("معرّف نوع الإجازة غير صالح");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `archive-leave-type-${id}`,
        operation: async () => {
          await archiveLeaveTypeRecord(id);
          await invalidateLeaveTypeQueries();
          return true;
        },
        onCommitted: () => {
          toast.success("تمت أرشفة وإزالة نوع الإجازة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر أرشفة نوع الإجازة");
        },
      });

      return result.ok;
    },
    [mode, invalidateLeaveTypeQueries],
  );

  const deduplicateLeaveTypes = useCallback(
    async (companyId?: string): Promise<{ ok: boolean; removedCount: number }> => {
      const result = await executeReliableMutation<{ removedCount: number; keptCount: number }>({
        mode,
        mutationKey: `deduplicate-leave-types-${companyId || "all"}`,
        operation: async () => {
          const res = await deduplicateLeaveTypesRecord(companyId);
          await invalidateLeaveTypeQueries();
          return res;
        },
        onCommitted: (data) => {
          if (data && data.removedCount > 0) {
            toast.success(`تم تنظيف وإزالة ${data.removedCount} من أنواع الإجازات المكررة بنجاح`);
          } else {
            toast.info("لا توجد أنواع إجازات مكررة بحاجة إلى تنظيف");
          }
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تنظيف أنواع الإجازات المكررة");
        },
      });

      return {
        ok: result.ok,
        removedCount: result.data?.removedCount ?? 0,
      };
    },
    [mode, invalidateLeaveTypeQueries],
  );

  const adjustLeaveBalance = useCallback(
    async (
      employeeId: string,
      leaveTypeId: string,
      days: number,
      reason: string,
      year?: number,
    ): Promise<boolean> => {
      if (!employeeId || !employeeId.trim() || !leaveTypeId || !leaveTypeId.trim()) {
        toast.error("يرجى تحديد الموظف ونوع الإجازة");
        return false;
      }
      if (!Number.isFinite(days) || days === 0) {
        toast.error("عدد أيام التسوية يجب أن يكون رقماً صالحاً لا يساوي صفراً");
        return false;
      }
      if (year !== undefined && !isValidCalendarYear(year)) {
        toast.error("السنة المحددة لتسوية الرصيد غير صالحة");
        return false;
      }
      const normalizedDays = roundLeaveDays(days);
      if (normalizedDays === 0) {
        toast.error("عدد أيام التسوية يجب أن يكون رقماً صالحاً لا يساوي صفراً");
        return false;
      }

      const result = await executeReliableMutation({
        mode,
        mutationKey: `adjust-leave-${employeeId}-${leaveTypeId}`,
        operation: async () => {
          await adjustLeaveBalanceRecord(employeeId, leaveTypeId, normalizedDays, reason, year);
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.balances() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          return true;
        },
        onCommitted: () => {
          toast.success("تم تعديل وتسوية رصيد الإجازة وتوثيق الحركة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تسوية رصيد الإجازة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const initializeLeaveBalances = useCallback(
    async (options: {
      year: number;
      companyId?: string;
      includeStatutory?: boolean;
      educational30Policy?: boolean;
      prorateNewHires?: boolean;
      overwriteUnmodified?: boolean;
    }): Promise<InitializeCompanyLeaveBalancesResult | null> => {
      if (!isValidCalendarYear(options.year)) {
        toast.error("السنة المحددة لفتح الأرصدة غير صالحة");
        return null;
      }

      const result = await executeReliableMutation<InitializeCompanyLeaveBalancesResult>({
        mode,
        mutationKey: `init-leave-balances-${options.year}-${options.companyId || "current"}`,
        operation: async () => {
          const res = (await initializeCompanyLeaveBalancesRecord(
            options,
          )) as unknown as InitializeCompanyLeaveBalancesResult;
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.leaves.balances() }),
            queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all }),
            queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
          ]);
          return res;
        },
        onCommitted: (data) => {
          if (data?.message) {
            toast.success(data.message);
          } else {
            toast.success(`تم تأسيس أرصدة الإجازات لسنة ${options.year} بنجاح`);
          }
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر تأسيس أرصدة الإجازات الجماعي");
        },
      });

      return result.ok && result.data ? result.data : null;
    },
    [mode, queryClient],
  );

  const accrueLeaveBalances = useCallback(
    async (
      year: number,
      periodMonth?: number,
      leaveTypeId?: string,
      companyId?: string,
    ): Promise<boolean> => {
      if (!isValidCalendarYear(year)) {
        toast.error("السنة المحددة لاستحقاق الأرصدة غير صالحة");
        return false;
      }
      if (periodMonth !== undefined && (!Number.isInteger(periodMonth) || periodMonth < 1 || periodMonth > 12)) {
        toast.error("الشهر المحدد لاستحقاق الأرصدة يجب أن يكون بين 1 و 12");
        return false;
      }

      const result = await executeReliableMutation<string | undefined>({
        mode,
        mutationKey: `accrue-leaves-${year}-${periodMonth || "all"}`,
        operation: async () => {
          const res = (await runLeaveAccrualRecord(year, periodMonth, leaveTypeId, companyId)) as
            | { message?: string }
            | null
            | undefined;
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.balances() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          return res?.message;
        },
        demoOperation: () => undefined,
        onCommitted: (msg) => {
          toast.success(msg || `تم استحقاق وترحيل أرصدة الإجازات بنجاح لسنة ${year}`);
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر استحقاق أرصدة الإجازات");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const carryoverLeaveBalances = useCallback(
    async (
      sourceYear: number,
      targetYear: number,
      leaveTypeId?: string,
      companyId?: string,
    ): Promise<boolean> => {
      if (!isValidCalendarYear(sourceYear) || !isValidCalendarYear(targetYear) || targetYear <= sourceYear) {
        toast.error("سنة الترحيل المستهدفة يجب أن تكون لاحقة لسنة المصدر");
        return false;
      }

      const result = await executeReliableMutation<string | undefined>({
        mode,
        mutationKey: `carryover-leaves-${sourceYear}-${targetYear}`,
        operation: async () => {
          const res = (await runLeaveCarryoverRecord(sourceYear, targetYear, leaveTypeId, companyId)) as
            | { message?: string }
            | null
            | undefined;
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.balances() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          return res?.message;
        },
        demoOperation: () => undefined,
        onCommitted: (msg) => {
          toast.success(msg || `تم ترحيل أرصدة الإجازات بنجاح من ${sourceYear} إلى ${targetYear}`);
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر ترحيل أرصدة الإجازات");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  const expireCarryoverBalances = useCallback(
    async (year: number, companyId?: string, asOfDate?: string): Promise<boolean> => {
      if (!isValidCalendarYear(year)) {
        toast.error("السنة المحددة لإنهاء صلاحية الأرصدة المرحلة غير صالحة");
        return false;
      }
      if (asOfDate && !parseStrictDate(asOfDate)) {
        toast.error("تاريخ الاحتساب المرجعي غير صالح");
        return false;
      }

      const result = await executeReliableMutation<string | undefined>({
        mode,
        mutationKey: `expire-carryover-${year}-${companyId || "all"}`,
        operation: async () => {
          const res = await runLeaveCarryoverExpiryRecord(year, asOfDate, companyId);
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.balances() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.leaves.all });
          return res?.message;
        },
        demoOperation: () => undefined,
        onCommitted: (msg) => {
          toast.success(msg || "تم إنهاء صلاحية الأرصدة المرحلة بنجاح");
        },
        onRejected: (err) => {
          toast.error(err.message || "تعذر إنهاء صلاحية الأرصدة المرحلة");
        },
      });

      return result.ok;
    },
    [mode, queryClient],
  );

  return {
    applyLeave,
    resubmitLeave,
    decideLeave,
    addLeaveType,
    updateLeaveType,
    archiveLeaveType,
    deduplicateLeaveTypes,
    adjustLeaveBalance,
    initializeLeaveBalances,
    accrueLeaveBalances,
    carryoverLeaveBalances,
    expireCarryoverBalances,
  };
}
