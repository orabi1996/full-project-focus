// Pure leave balance vs. leave request reconciliation engine (zero React/DOM imports).

export interface ReconcilableLeaveBalance {
  id?: string;
  employeeId: string;
  employeeName?: string;
  leaveTypeId: string;
  leaveTypeName?: string;
  entitledDays?: number;
  annualEntitlement?: number;
  usedDays?: number;
  remainingDays?: number;
  balance?: number;
  carryoverDays?: number;
  year?: number;
}

export interface ReconcilableLeaveRequest {
  id?: string;
  employeeId?: string;
  employeeName?: string;
  leaveTypeId?: string;
  leaveTypeName?: string;
  startDate?: string;
  endDate?: string;
  days?: number;
  status?: string;
  isPaid?: boolean;
}

export interface LeaveReconciliationIssue {
  employeeId: string;
  employeeName: string;
  leaveTypeName: string;
  kind:
    | "negative_balance"
    | "usage_mismatch"
    | "unpaid_leave_payroll_impact"
    | "pending_request_overflow";
  expectedUsedDays: number;
  recordedUsedDays: number;
  deltaDays: number;
  remainingDays: number;
  messageAr: string;
}

export interface LeaveBalanceReconciliationReport {
  year: number;
  totalBalancesChecked: number;
  totalApprovedPaidDays: number;
  totalApprovedUnpaidDays: number;
  totalPendingDays: number;
  negativeBalancesCount: number;
  mismatchCount: number;
  unpaidLeaveRequestsCount: number;
  issues: LeaveReconciliationIssue[];
  isReconciled: boolean;
}

const USAGE_TOLERANCE_DAYS = 0.01;
const MS_PER_DAY = 86_400_000;

const APPROVED_STATUSES = new Set(["approved", "completed", "in_execution"]);
const PENDING_STATUSES = new Set(["submitted", "pending_approval", "pending"]);

const ISSUE_PRIORITY: Record<LeaveReconciliationIssue["kind"], number> = {
  negative_balance: 0,
  usage_mismatch: 1,
  pending_request_overflow: 2,
  unpaid_leave_payroll_impact: 3,
};

interface AggregatedBucket {
  employeeId: string;
  employeeName: string;
  leaveTypeId: string;
  leaveTypeName: string;
  approvedPaidDays: number;
  approvedUnpaidDays: number;
  pendingDays: number;
  unpaidRequestsCount: number;
}

function roundDays(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const scaled = Math.abs(value) * 100;
  const rounded =
    (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / 100) * sign;
  return rounded === 0 ? 0 : rounded;
}

function toFiniteNumber(value: number | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function formatDays(value: number): string {
  return String(roundDays(value));
}

function parseUtcDate(value?: string): number | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const utcMs = Date.UTC(year, month - 1, day);
    const verify = new Date(utcMs);
    if (
      verify.getUTCFullYear() !== year ||
      verify.getUTCMonth() !== month - 1 ||
      verify.getUTCDate() !== day
    ) {
      return null;
    }
    return utcMs;
  }

  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Computes the leave days from `request` that fall inside the given calendar `year`.
 * Handles single-year, cross-year (prorated by overlapping calendar days), single-date,
 * and dateless request inputs strictly without timezone drift.
 */
function resolveRequestDaysInYear(request: ReconcilableLeaveRequest, year: number): number {
  const hasStartRaw = typeof request.startDate === "string" && request.startDate.trim().length > 0;
  const hasEndRaw = typeof request.endDate === "string" && request.endDate.trim().length > 0;

  const explicitDays =
    typeof request.days === "number" ? (Number.isFinite(request.days) ? request.days : 0) : null;

  if (explicitDays !== null && explicitDays <= 0) {
    return 0;
  }

  if (!hasStartRaw && !hasEndRaw) {
    return explicitDays !== null ? roundDays(explicitDays) : 0;
  }

  const startMs = hasStartRaw ? parseUtcDate(request.startDate) : null;
  const endMs = hasEndRaw ? parseUtcDate(request.endDate) : null;

  if ((hasStartRaw && startMs === null) || (hasEndRaw && endMs === null)) {
    return 0;
  }

  const yearStartMs = Date.UTC(year, 0, 1);
  const yearEndMs = Date.UTC(year, 11, 31);

  if (startMs !== null && endMs !== null) {
    if (endMs < startMs) return 0;
    const overlapStart = Math.max(startMs, yearStartMs);
    const overlapEnd = Math.min(endMs, yearEndMs);
    if (overlapEnd < overlapStart) return 0;

    const totalCalendarDays = Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
    const overlapCalendarDays = Math.floor((overlapEnd - overlapStart) / MS_PER_DAY) + 1;

    if (overlapCalendarDays === totalCalendarDays) {
      return roundDays(explicitDays !== null ? explicitDays : totalCalendarDays);
    }

    const baseDays = explicitDays !== null ? explicitDays : totalCalendarDays;
    return roundDays(baseDays * (overlapCalendarDays / totalCalendarDays));
  }

  const singleDateMs = startMs ?? endMs;
  if (singleDateMs === null) return 0;
  const singleYear = new Date(singleDateMs).getUTCFullYear();
  if (singleYear !== year) return 0;

  return roundDays(explicitDays !== null ? explicitDays : 1);
}

function makeKey(employeeId: string, leaveTypeId: string): string {
  return `${employeeId}::${leaveTypeId}`;
}

function resolveRemainingDays(balance: ReconcilableLeaveBalance, recordedUsedDays: number): number {
  if (typeof balance.remainingDays === "number" && Number.isFinite(balance.remainingDays)) {
    return roundDays(balance.remainingDays);
  }
  if (typeof balance.balance === "number" && Number.isFinite(balance.balance)) {
    return roundDays(balance.balance);
  }
  const entitled = toFiniteNumber(balance.entitledDays ?? balance.annualEntitlement, 0);
  const carryover = toFiniteNumber(balance.carryoverDays, 0);
  return roundDays(entitled + carryover - recordedUsedDays);
}

export function reconcileLeaveBalancesWithRequests(params: {
  year: number;
  balances: ReconcilableLeaveBalance[];
  requests: ReconcilableLeaveRequest[];
}): LeaveBalanceReconciliationReport {
  const year =
    Number.isInteger(params.year) && params.year >= 1900 && params.year <= 2200
      ? params.year
      : new Date().getUTCFullYear();

  const balances = Array.isArray(params.balances) ? params.balances : [];
  const requests = Array.isArray(params.requests) ? params.requests : [];

  const buckets = new Map<string, AggregatedBucket>();
  let totalApprovedPaidDays = 0;
  let totalApprovedUnpaidDays = 0;
  let totalPendingDays = 0;
  let unpaidLeaveRequestsCount = 0;

  for (const request of requests) {
    const employeeId = request.employeeId?.trim() ?? "";
    if (!employeeId) continue;

    const status = request.status?.trim().toLowerCase() ?? "";
    const isApproved = APPROVED_STATUSES.has(status);
    const isPending = PENDING_STATUSES.has(status);
    if (!isApproved && !isPending) continue;

    const daysInYear = resolveRequestDaysInYear(request, year);
    if (daysInYear <= 0) continue;

    const leaveTypeId =
      request.leaveTypeId?.trim() || request.leaveTypeName?.trim() || "unspecified";
    const leaveTypeName = request.leaveTypeName?.trim() || leaveTypeId;
    const employeeName = request.employeeName?.trim() || employeeId;
    const key = makeKey(employeeId, leaveTypeId);

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        employeeId,
        employeeName,
        leaveTypeId,
        leaveTypeName,
        approvedPaidDays: 0,
        approvedUnpaidDays: 0,
        pendingDays: 0,
        unpaidRequestsCount: 0,
      };
      buckets.set(key, bucket);
    } else {
      if (bucket.employeeName === employeeId && request.employeeName?.trim()) {
        bucket.employeeName = request.employeeName.trim();
      }
      if (bucket.leaveTypeName === leaveTypeId && request.leaveTypeName?.trim()) {
        bucket.leaveTypeName = request.leaveTypeName.trim();
      }
    }

    if (isApproved) {
      const isPaid = request.isPaid !== false;
      if (isPaid) {
        bucket.approvedPaidDays = roundDays(bucket.approvedPaidDays + daysInYear);
        totalApprovedPaidDays = roundDays(totalApprovedPaidDays + daysInYear);
      } else {
        bucket.approvedUnpaidDays = roundDays(bucket.approvedUnpaidDays + daysInYear);
        bucket.unpaidRequestsCount += 1;
        totalApprovedUnpaidDays = roundDays(totalApprovedUnpaidDays + daysInYear);
        unpaidLeaveRequestsCount += 1;
      }
    } else if (isPending) {
      bucket.pendingDays = roundDays(bucket.pendingDays + daysInYear);
      totalPendingDays = roundDays(totalPendingDays + daysInYear);
    }
  }

  const issues: LeaveReconciliationIssue[] = [];
  const checkedKeys = new Set<string>();
  const balanceSnapshotByKey = new Map<
    string,
    { recordedUsedDays: number; remainingDays: number; employeeName: string; leaveTypeName: string }
  >();
  let totalBalancesChecked = 0;
  let negativeBalancesCount = 0;
  let mismatchCount = 0;

  for (const balance of balances) {
    if (balance.year !== undefined && Number.isFinite(balance.year) && balance.year !== year) {
      continue;
    }

    const employeeId = balance.employeeId?.trim() ?? "";
    if (!employeeId) continue;

    totalBalancesChecked += 1;

    const leaveTypeId =
      balance.leaveTypeId?.trim() || balance.leaveTypeName?.trim() || "unspecified";
    const key = makeKey(employeeId, leaveTypeId);
    const bucket = buckets.get(key);

    const employeeName =
      balance.employeeName?.trim() || bucket?.employeeName || "موظف غير محدد";
    const leaveTypeName =
      balance.leaveTypeName?.trim() || bucket?.leaveTypeName || leaveTypeId || "نوع إجازة غير محدد";

    const recordedUsedDays = roundDays(toFiniteNumber(balance.usedDays, 0));
    const remainingDays = resolveRemainingDays(balance, recordedUsedDays);
    const approvedPaidDays = bucket?.approvedPaidDays ?? 0;
    const approvedUnpaidDays = bucket?.approvedUnpaidDays ?? 0;
    const expectedUsedDays = roundDays(approvedPaidDays + approvedUnpaidDays);
    const pendingDays = bucket?.pendingDays ?? 0;

    checkedKeys.add(key);
    balanceSnapshotByKey.set(key, {
      recordedUsedDays,
      remainingDays,
      employeeName,
      leaveTypeName,
    });

    if (remainingDays < 0) {
      negativeBalancesCount += 1;
      issues.push({
        employeeId,
        employeeName,
        leaveTypeName,
        kind: "negative_balance",
        expectedUsedDays,
        recordedUsedDays,
        deltaDays: remainingDays,
        remainingDays,
        messageAr: `الرصيد المتبقي سالب (${formatDays(remainingDays)} يوم) ويتطلب تسوية أو مراجعة إدارية.`,
      });
    }

    const usageDelta = roundDays(expectedUsedDays - recordedUsedDays);
    if (Math.abs(usageDelta) > USAGE_TOLERANCE_DAYS) {
      mismatchCount += 1;
      const messageAr =
        usageDelta > 0
          ? `فارق استخدام: الطلبات المعتمدة (${formatDays(expectedUsedDays)} يوم) تتجاوز المسجل في الرصيد (${formatDays(recordedUsedDays)} يوم) بفارق +${formatDays(usageDelta)} يوم.`
          : `فارق استخدام: المسجل في الرصيد (${formatDays(recordedUsedDays)} يوم) يتجاوز الطلبات المعتمدة (${formatDays(expectedUsedDays)} يوم) بفارق ${formatDays(usageDelta)} يوم.`;
      issues.push({
        employeeId,
        employeeName,
        leaveTypeName,
        kind: "usage_mismatch",
        expectedUsedDays,
        recordedUsedDays,
        deltaDays: usageDelta,
        remainingDays,
        messageAr,
      });
    }

    if (pendingDays > 0 && pendingDays - remainingDays > USAGE_TOLERANCE_DAYS) {
      const overflowDays = roundDays(pendingDays - remainingDays);
      issues.push({
        employeeId,
        employeeName,
        leaveTypeName,
        kind: "pending_request_overflow",
        expectedUsedDays,
        recordedUsedDays,
        deltaDays: overflowDays,
        remainingDays,
        messageAr: `الطلبات المعلقة (${formatDays(pendingDays)} يوم) تتجاوز الرصيد المتبقي (${formatDays(remainingDays)} يوم) بعجز محتمل ${formatDays(overflowDays)} يوم.`,
      });
    }
  }

  for (const [key, bucket] of buckets.entries()) {
    const snapshot = balanceSnapshotByKey.get(key);
    const employeeName = snapshot?.employeeName || bucket.employeeName || "موظف غير محدد";
    const leaveTypeName = snapshot?.leaveTypeName || bucket.leaveTypeName || "نوع إجازة غير محدد";

    // Approved paid leaves with no balance record indicate an untracked deduction mismatch.
    if (!checkedKeys.has(key) && bucket.approvedPaidDays > USAGE_TOLERANCE_DAYS) {
      mismatchCount += 1;
      issues.push({
        employeeId: bucket.employeeId,
        employeeName,
        leaveTypeName,
        kind: "usage_mismatch",
        expectedUsedDays: bucket.approvedPaidDays,
        recordedUsedDays: 0,
        deltaDays: bucket.approvedPaidDays,
        remainingDays: 0,
        messageAr: `توجد إجازات مدفوعة معتمدة (${formatDays(bucket.approvedPaidDays)} يوم) دون سجل رصيد مقابل للموظف في سنة ${year}.`,
      });
    }

    if (bucket.approvedUnpaidDays > 0) {
      const countLabel =
        bucket.unpaidRequestsCount === 1
          ? "طلب واحد"
          : bucket.unpaidRequestsCount === 2
            ? "طلبين"
            : `${bucket.unpaidRequestsCount} طلبات`;
      issues.push({
        employeeId: bucket.employeeId,
        employeeName,
        leaveTypeName,
        kind: "unpaid_leave_payroll_impact",
        expectedUsedDays: bucket.approvedUnpaidDays,
        recordedUsedDays: snapshot?.recordedUsedDays ?? 0,
        deltaDays: bucket.approvedUnpaidDays,
        remainingDays: snapshot?.remainingDays ?? 0,
        messageAr: `إجازة غير مدفوعة معتمدة بإجمالي ${formatDays(bucket.approvedUnpaidDays)} يوم (${countLabel}) يجب خصمها في مسير الرواتب.`,
      });
    }
  }

  issues.sort((a, b) => {
    const priorityDiff = ISSUE_PRIORITY[a.kind] - ISSUE_PRIORITY[b.kind];
    if (priorityDiff !== 0) return priorityDiff;
    const magnitudeDiff = Math.abs(b.deltaDays) - Math.abs(a.deltaDays);
    if (magnitudeDiff !== 0) return magnitudeDiff;
    return a.employeeName.localeCompare(b.employeeName, "ar");
  });

  return {
    year,
    totalBalancesChecked,
    totalApprovedPaidDays,
    totalApprovedUnpaidDays,
    totalPendingDays,
    negativeBalancesCount,
    mismatchCount,
    unpaidLeaveRequestsCount,
    issues,
    isReconciled: issues.length === 0,
  };
}
