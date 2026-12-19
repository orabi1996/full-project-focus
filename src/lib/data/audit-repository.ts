import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useBootstrapData } from "../domains/bootstrap/use-bootstrap";
import { auditQueryKeys } from "../query/audit-query-keys";

const db = supabase as any;

export type AuditSeverity = "info" | "warning" | "critical" | "security";

export interface EnterpriseAuditEvent {
  id: string;
  companyId?: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  severity: AuditSeverity;
  changesSummary?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  isSensitive: boolean;
  prevEventHash?: string;
  eventHash?: string;
  timestamp: string;
}

export interface AuditIntegrityResult {
  isValid: boolean;
  status: "verified" | "tampered" | "verification_unavailable";
  totalRecords: number;
  validRecords: number;
  tamperedEventId?: string;
  verifiedAt: string;
}

export interface BackgroundJob {
  id: string;
  companyId: string;
  jobType: string;
  payload: Record<string, unknown>;
  status: "queued" | "running" | "completed" | "failed" | "dead_letter";
  priority: number;
  attempts: number;
  maxAttempts: number;
  scheduledFor: string;
  startedAt?: string;
  completedAt?: string;
  nextRetryAt?: string;
  errorLog?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeadLetterJob {
  id: string;
  jobId: string;
  companyId: string;
  jobType: string;
  payload: Record<string, unknown>;
  failureReason: string;
  failedAt: string;
  attemptsMade: number;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface OperationsHealthSummary {
  companyId?: string;
  pendingTasks: number;
  overdueTasks: number;
  slaBreachedTasks: number;
  slaComplianceRate: number;
  queuedJobs: number;
  runningJobs: number;
  failedJobs: number;
  deadLetterCount: number;
  unreadNotifications: number;
  auditEventsToday: number;
  securityEventsToday: number;
  observedAt: string;
}

// Sensitive Field Masking
const SENSITIVE_KEYS = [
  "password",
  "token",
  "secret",
  "api_key",
  "apiKey",
  "access_token",
  "national_id",
  "nationalIdOrIqama",
  "iqama",
  "iban",
  "bank_account",
  "basic_salary",
  "basicSalary",
  "gross_salary",
  "grossSalary",
];

const FULL_MASK_KEYS = ["password", "token", "secret"];

export function maskSensitiveData(obj: Record<string, unknown> | null | undefined): Record<string, unknown> | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const isFullMask = FULL_MASK_KEYS.some((f) => key.toLowerCase().includes(f.toLowerCase()));
    const isSensitive = isFullMask || SENSITIVE_KEYS.some((sk) => key.toLowerCase().includes(sk.toLowerCase()));
    
    if (isFullMask) {
      result[key] = "******";
    } else if (isSensitive) {
      if (typeof value === "string") {
        result[key] = value.length > 4 ? `***${value.slice(-4)}` : "******";
      } else if (typeof value === "number") {
        result[key] = "[CONFIDENTIAL]";
      } else {
        result[key] = "******";
      }
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      result[key] = maskSensitiveData(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

// Compute deterministic hash simulation in TS
export function computeLocalAuditHash(
  prevHash: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  timestamp: string,
): string {
  const content = `${prevHash || "GENESIS_ROOT"}:${actorId || "SYSTEM"}:${action}:${entityType}:${entityId}:${timestamp}`;
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return `hash_${Math.abs(hash).toString(16).padStart(8, "0")}`;
}

function isMissingRpcError(error: { message?: string; code?: string } | null | undefined): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    /could not find the function|schema cache|function .* does not exist/i.test(errMsg)
  );
}

export function mapAuditEventRow(row: Record<string, any>): EnterpriseAuditEvent {
  return {
    id: row.id,
    companyId: row.company_id || undefined,
    actorId: row.actor_id || "system",
    actorName: row.actor_name || "النظام",
    actorRole: row.actor_role || "system",
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityName: row.entity_name || undefined,
    severity: (row.severity || "info") as AuditSeverity,
    changesSummary: row.changes_summary || undefined,
    beforeState: row.before_state || undefined,
    afterState: row.after_state || undefined,
    ipAddress: row.ip_address || "127.0.0.1",
    userAgent: row.user_agent || undefined,
    isSensitive: Boolean(row.is_sensitive),
    prevEventHash: row.prev_event_hash || undefined,
    eventHash: row.event_hash || undefined,
    timestamp: row.created_at || new Date().toISOString(),
  };
}

// ============================================================================
// SERVER FETCHERS
// ============================================================================
export async function fetchAuditEventsServer(params: {
  companyId?: string;
  entityType?: string;
  severity?: string;
  isSensitive?: boolean;
  searchTerm?: string;
  limit?: number;
}): Promise<EnterpriseAuditEvent[]> {
  let query = db
    .from("audit_events")
    .select("*")
    .order("created_at", { ascending: false });

  if (params.companyId) {
    query = query.or(`company_id.eq.${params.companyId},company_id.is.null`);
  }
  if (params.entityType && params.entityType !== "all") {
    query = query.eq("entity_type", params.entityType);
  }
  if (params.severity && params.severity !== "all") {
    query = query.eq("severity", params.severity);
  }
  if (params.isSensitive) {
    query = query.eq("is_sensitive", true);
  }
  if (params.limit) {
    query = query.limit(params.limit);
  } else {
    query = query.limit(300);
  }

  const { data, error } = await query;
  if (error) {
    console.warn("[AuditRepo] fetch error:", error.message);
    throw error;
  }
  return (data || []).map(mapAuditEventRow);
}

export async function verifyAuditIntegrityServer(companyId?: string): Promise<AuditIntegrityResult> {
  const { data, error } = await db.rpc("verify_audit_trail_integrity", {
    p_company_id: companyId || null,
  });
  if (error) {
    console.warn("[AuditRepo] integrity verify error:", error.message);
    throw new Error(`تعذر التحقق من سلامة سجل التدقيق: ${error.message}`);
  }
  if (!data || typeof data !== "object") {
    throw new Error("تعذر التحقق من سلامة سجل التدقيق: لم يرجع الخادم نتيجة صالحة");
  }
  const isValid = Boolean(data.is_valid);
  const status: AuditIntegrityResult["status"] =
    data.status === "verified" || data.status === "tampered"
      ? data.status
      : isValid
        ? "verified"
        : "tampered";
  return {
    isValid,
    status,
    totalRecords: Number(data.total_records || 0),
    validRecords: Number(data.valid_records || 0),
    tamperedEventId: data.tampered_event_id || undefined,
    verifiedAt: data.verified_at || new Date().toISOString(),
  };
}

export async function fetchBackgroundJobsServer(companyId: string): Promise<BackgroundJob[]> {
  const { data, error } = await db
    .from("background_jobs")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.warn("[AuditRepo] background jobs fetch error:", error.message);
    throw new Error(`تعذر تحميل المهام الخلفية: ${error.message}`);
  }
  return (data || []).map((r: any) => ({
    id: r.id,
    companyId: r.company_id,
    jobType: r.job_type,
    payload: r.payload || {},
    status: r.status,
    priority: Number(r.priority || 5),
    attempts: Number(r.attempts || 0),
    maxAttempts: Number(r.max_attempts || 5),
    scheduledFor: r.scheduled_for,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    nextRetryAt: r.next_retry_at,
    errorLog: r.error_log,
    lastError: r.last_error,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export async function fetchDeadLetterJobsServer(companyId: string): Promise<DeadLetterJob[]> {
  const { data, error } = await db
    .from("dead_letter_jobs")
    .select("*")
    .eq("company_id", companyId)
    .order("failed_at", { ascending: false })
    .limit(50);

  if (error) {
    console.warn("[AuditRepo] dead letters fetch error:", error.message);
    throw new Error(`تعذر تحميل سجل المهام المتعثرة: ${error.message}`);
  }
  return (data || []).map((r: any) => ({
    id: r.id,
    jobId: r.job_id,
    companyId: r.company_id,
    jobType: r.job_type,
    payload: r.payload || {},
    failureReason: r.failure_reason,
    failedAt: r.failed_at,
    attemptsMade: Number(r.attempts_made || 5),
    resolved: Boolean(r.resolved),
    resolvedAt: r.resolved_at,
    resolvedBy: r.resolved_by,
    resolutionNote: r.resolution_note,
  }));
}

export async function fetchOperationsHealthSummaryServer(companyId: string): Promise<OperationsHealthSummary> {
  const { data, error } = await db.rpc("get_operations_health_summary", {
    p_company_id: companyId,
  });
  if (error) {
    console.warn("[AuditRepo] health summary error:", error.message);
    throw new Error(`تعذر تحميل ملخص صحة العمليات: ${error.message}`);
  }
  return {
    companyId: data?.company_id,
    pendingTasks: Number(data?.pending_tasks || 0),
    overdueTasks: Number(data?.overdue_tasks || 0),
    slaBreachedTasks: Number(data?.sla_breached_tasks || 0),
    slaComplianceRate: Number(data?.sla_compliance_rate || 100),
    queuedJobs: Number(data?.queued_jobs || 0),
    runningJobs: Number(data?.running_jobs || 0),
    failedJobs: Number(data?.failed_jobs || 0),
    deadLetterCount: Number(data?.dead_letter_count || 0),
    unreadNotifications: Number(data?.unread_notifications || 0),
    auditEventsToday: Number(data?.audit_events_today || 0),
    securityEventsToday: Number(data?.security_events_today || 0),
    observedAt: data?.observed_at || new Date().toISOString(),
  };
}

// ============================================================================
// MUTATIONS
// ============================================================================
export async function logEnterpriseAuditEventRecord(payload: {
  companyId?: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  entityName?: string;
  severity?: AuditSeverity;
  changesSummary?: string;
  beforeState?: Record<string, unknown>;
  afterState?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  isSensitive?: boolean;
}): Promise<{ ok: boolean; eventId?: string; eventHash?: string; error?: string }> {
  // Mask sensitive fields before persisting
  const maskedBefore = maskSensitiveData(payload.beforeState);
  const maskedAfter = maskSensitiveData(payload.afterState);

  const { data, error } = await db.rpc("log_enterprise_audit_event", {
    p_company_id: payload.companyId || null,
    p_actor_id: payload.actorId || null,
    p_actor_name: payload.actorName,
    p_actor_role: payload.actorRole,
    p_action: payload.action,
    p_entity_type: payload.entityType,
    p_entity_id: payload.entityId,
    p_entity_name: payload.entityName || null,
    p_severity: payload.severity || "info",
    p_changes_summary: payload.changesSummary || null,
    p_before_state: maskedBefore || null,
    p_after_state: maskedAfter || null,
    p_ip_address: payload.ipAddress || "127.0.0.1",
    p_user_agent: payload.userAgent || null,
    p_is_sensitive: Boolean(payload.isSensitive),
  });

  if (error) {
    if (!isMissingRpcError(error)) {
      console.error("[AuditRepo] RPC logging error:", error.message);
      return { ok: false, error: error.message };
    }

    console.warn("[AuditRepo] RPC logging unavailable, using fallback insert:", error.message);
    const { error: insertError } = await db.from("audit_events").insert({
      company_id: payload.companyId || null,
      actor_id: payload.actorId || null,
      actor_name: payload.actorName,
      actor_role: payload.actorRole,
      action: payload.action,
      entity_type: payload.entityType,
      entity_id: payload.entityId,
      entity_name: payload.entityName || null,
      severity: payload.severity || "info",
      changes_summary: payload.changesSummary || null,
      before_state: maskedBefore || null,
      after_state: maskedAfter || null,
      ip_address: payload.ipAddress || "127.0.0.1",
      user_agent: payload.userAgent || null,
      is_sensitive: Boolean(payload.isSensitive),
      created_at: new Date().toISOString(),
    });
    if (insertError) {
      console.error("[AuditRepo] fallback audit insert failed:", insertError.message);
      return { ok: false, error: insertError.message };
    }
    return { ok: true };
  }

  return { ok: true, eventId: data?.event_id, eventHash: data?.event_hash };
}

export async function retryDeadLetterJobRecord(deadLetterId: string): Promise<void> {
  const { error } = await db.rpc("retry_dead_letter_job", {
    p_dead_letter_id: deadLetterId,
  });
  if (error) throw new Error(error.message);
}

// ============================================================================
// REACT HOOKS
// ============================================================================
export function useEnterpriseAuditEvents(filters?: {
  entityType?: string;
  severity?: string;
  isSensitive?: boolean;
  searchTerm?: string;
}) {
  const { session } = useAuth();
  const isLive = Boolean(session);
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  return useQuery<EnterpriseAuditEvent[]>({
    queryKey: auditQueryKeys.list(companyId, filters),
    queryFn: async () => {
      if (!isLive) return [];
      return fetchAuditEventsServer({
        companyId,
        entityType: filters?.entityType,
        severity: filters?.severity,
        isSensitive: filters?.isSensitive,
        searchTerm: filters?.searchTerm,
      });
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

export function useAuditIntegrityCheck() {
  const { session } = useAuth();
  const isLive = Boolean(session);
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  return useQuery<AuditIntegrityResult>({
    queryKey: auditQueryKeys.integrity(companyId),
    queryFn: async () => {
      if (!isLive) {
        return {
          isValid: false,
          status: "verification_unavailable",
          totalRecords: 0,
          validRecords: 0,
          verifiedAt: new Date().toISOString(),
        };
      }
      return verifyAuditIntegrityServer(companyId);
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useBackgroundJobs() {
  const { session } = useAuth();
  const isLive = Boolean(session);
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  return useQuery<BackgroundJob[]>({
    queryKey: auditQueryKeys.backgroundJobs(companyId),
    queryFn: async () => {
      if (!isLive || !companyId) return [];
      return fetchBackgroundJobsServer(companyId);
    },
    enabled: isLive && Boolean(companyId),
    staleTime: 10_000,
    refetchInterval: 20_000,
  });
}

export function useDeadLetterJobs() {
  const { session } = useAuth();
  const isLive = Boolean(session);
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  return useQuery<DeadLetterJob[]>({
    queryKey: auditQueryKeys.deadLetterJobs(companyId),
    queryFn: async () => {
      if (!isLive || !companyId) return [];
      return fetchDeadLetterJobsServer(companyId);
    },
    enabled: isLive && Boolean(companyId),
    staleTime: 15_000,
  });
}

export function useOperationsHealthSummary() {
  const { session } = useAuth();
  const isLive = Boolean(session);
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  return useQuery<OperationsHealthSummary>({
    queryKey: auditQueryKeys.healthSummary(companyId),
    queryFn: async () => {
      if (!isLive || !companyId) {
        return {
          companyId,
          pendingTasks: 0,
          overdueTasks: 0,
          slaBreachedTasks: 0,
          slaComplianceRate: 100,
          queuedJobs: 0,
          runningJobs: 0,
          failedJobs: 0,
          deadLetterCount: 0,
          unreadNotifications: 0,
          auditEventsToday: 0,
          securityEventsToday: 0,
          observedAt: new Date().toISOString(),
        };
      }
      return fetchOperationsHealthSummaryServer(companyId);
    },
    enabled: isLive && Boolean(companyId),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useAuditMutations() {
  const queryClient = useQueryClient();
  const bootstrap = useBootstrapData();
  const companyId = bootstrap.company?.id;

  const logAuditEvent = useCallback(
    async (
      action: string,
      entityType: string,
      entityId: string,
      entityName?: string,
      changesSummary?: string,
      actor?: { id: string; name: string; role: string },
      options?: {
        severity?: AuditSeverity;
        beforeState?: Record<string, unknown>;
        afterState?: Record<string, unknown>;
        isSensitive?: boolean;
      },
    ): Promise<void> => {
      const result = await logEnterpriseAuditEventRecord({
        companyId,
        actorId: actor?.id,
        actorName: actor?.name || "النظام",
        actorRole: actor?.role || "system",
        action,
        entityType,
        entityId,
        entityName,
        severity: options?.severity || "info",
        changesSummary,
        beforeState: options?.beforeState,
        afterState: options?.afterState,
        isSensitive: options?.isSensitive,
      });

      if (!result.ok) {
        throw new Error(result.error || "تعذر تسجيل حدث التدقيق");
      }

      await queryClient.invalidateQueries({ queryKey: auditQueryKeys.all });
    },
    [queryClient, companyId],
  );

  const retryDeadLetterJob = useCallback(
    async (deadLetterId: string) => {
      await retryDeadLetterJobRecord(deadLetterId);
      await queryClient.invalidateQueries({ queryKey: auditQueryKeys.all });
    },
    [queryClient],
  );

  return {
    logAuditEvent,
    retryDeadLetterJob,
  };
}
