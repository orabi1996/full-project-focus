import { sessionRequests } from "./session-requests";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import type {
  ApprovalChain,
  DelegationRule,
  RequestCategory,
  ServiceRequest,
} from "../../types";
import { useAuth } from "../auth/AuthContext";

import { toast } from "sonner";
import { useCallback } from "react";

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export interface PaginatedResult<T> {
  data: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface WorkflowKpis {
  inboxPending: number;
  myPending: number;
  myApproved: number;
  myRejected: number;
  myReturned: number;
  overdueCount: number;
}

export interface WorkflowRequestFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  type?: string;
  status?: string;
  departmentId?: string;
  dateFrom?: string;
  dateTo?: string;
}

// ----------------------------------------------------------------------------
// Guarded Missing-RPC / Missing-Table Helper
// ----------------------------------------------------------------------------

function isMissingRpcOrTableError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Never bypass authorization (42501) or validation (22023) errors
  if (errCode === "42501" || errCode === "22023") return false;
  return (
    errCode === "PGRST202" ||
    errCode === "42883" ||
    errCode === "PGRST205" ||
    errCode === "42P01" ||
    /could not find the (function|table)|schema cache|(function|relation) .* does not exist/i.test(
      errMsg,
    )
  );
}

function mapCategoryToBaselineRequestType(requestType: string): string {
  switch (requestType) {
    case "attendance_correction":
      return "attendance_fix";
    case "loan_advance":
      return "advance";
    case "expense_claim":
      return "expense";
    default:
      return requestType;
  }
}

function mapBaselineRequestTypeToCategory(dbType: string): RequestCategory {
  switch (dbType) {
    case "attendance_fix":
      return "attendance_correction";
    case "advance":
      return "loan_advance";
    case "expense":
      return "expense_claim";
    default:
      return (dbType || "leave") as RequestCategory;
  }
}

async function resolveFallbackApproverForStep(
  step: Record<string, unknown>,
  requesterEmp: {
    id: string;
    user_id: string | null;
    company_id: string | null;
    department_id: string | null;
    manager_id: string | null;
  },
): Promise<{ approverRole: string | null; approverUserId: string | null }> {
  const resolverType = String(
    step.resolverType ?? step.resolver_type ?? step.approverRole ?? step.approver_role ?? step.role ?? "",
  );
  const explicitUserId =
    (step.approverUserId as string | undefined) ??
    (step.approver_user_id as string | undefined) ??
    null;

  if (explicitUserId && explicitUserId !== requesterEmp.user_id) {
    return { approverRole: resolverType || null, approverUserId: explicitUserId };
  }

  if (resolverType === "direct_manager" || resolverType === "line_manager") {
    if (requesterEmp.manager_id) {
      const { data: mgr } = await supabase
        .from("employees")
        .select("user_id")
        .eq("id", requesterEmp.manager_id)
        .maybeSingle();
      if (mgr?.user_id && mgr.user_id !== requesterEmp.user_id) {
        return { approverRole: resolverType, approverUserId: mgr.user_id };
      }
    }
    return { approverRole: resolverType, approverUserId: null };
  }

  if (resolverType === "department_head" && requesterEmp.department_id) {
    const { data: dept } = await supabase
      .from("departments")
      .select("manager_employee_id")
      .eq("id", requesterEmp.department_id)
      .maybeSingle();
    if (dept?.manager_employee_id) {
      const { data: headEmp } = await supabase
        .from("employees")
        .select("user_id")
        .eq("id", dept.manager_employee_id)
        .maybeSingle();
      if (headEmp?.user_id && headEmp.user_id !== requesterEmp.user_id) {
        return { approverRole: resolverType, approverUserId: headEmp.user_id };
      }
    }
    return { approverRole: resolverType, approverUserId: null };
  }

  if (resolverType) {
    const { data: roleRows } = await (supabase as any)
      .from("user_roles")
      .select("user_id")
      .eq("role", resolverType);
    const candidateUserIds = ((roleRows ?? []) as Array<{ user_id: string }>)
      .map((r) => r.user_id)
      .filter((uid) => uid && uid !== requesterEmp.user_id);

    if (candidateUserIds.length > 0 && requesterEmp.company_id) {
      const { data: sameCompanyEmp } = await supabase
        .from("employees")
        .select("user_id")
        .eq("company_id", requesterEmp.company_id)
        .in("user_id", candidateUserIds)
        .limit(1)
        .maybeSingle();
      if (sameCompanyEmp?.user_id) {
        return { approverRole: resolverType, approverUserId: sameCompanyEmp.user_id };
      }
    }
    if (candidateUserIds.length > 0) {
      return { approverRole: resolverType, approverUserId: candidateUserIds[0] };
    }
  }

  return { approverRole: resolverType || null, approverUserId: null };
}

// ----------------------------------------------------------------------------
// Low-Level RPC Callers
// ----------------------------------------------------------------------------

function normalizeServiceRequestType(req: ServiceRequest): ServiceRequest {
  const payloadType =
    req?.payload && typeof (req.payload as Record<string, unknown>).request_type === "string"
      ? String((req.payload as Record<string, unknown>).request_type).trim()
      : "";
  const resolved = mapBaselineRequestTypeToCategory(payloadType || String(req.type || "general"));
  return {
    ...req,
    type: resolved,
  };
}

export async function fetchWorkflowInboxRecord(
  filters: WorkflowRequestFilters = {},
): Promise<PaginatedResult<ServiceRequest>> {
  const { data, error } = await (supabase as any).rpc("get_workflow_inbox_paginated", {
    p_filters: filters as Record<string, unknown>,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(1, filters.pageSize || 20));
    if (!userId) {
      return { data: [], totalCount: 0, page, pageSize };
    }
    const fallback = await sessionRequests(userId, "inbox", filters);
    return { ...fallback, data: fallback.data.map(normalizeServiceRequestType) };
  }

  const res = data as {
    data: ServiceRequest[];
    total_count: number;
    page: number;
    page_size: number;
  };

  return {
    data: (res?.data || []).map(normalizeServiceRequestType),
    totalCount: res?.total_count || 0,
    page: res?.page || 1,
    pageSize: res?.page_size || 20,
  };
}

export async function fetchMyWorkflowRequestsRecord(
  filters: WorkflowRequestFilters = {},
): Promise<PaginatedResult<ServiceRequest>> {
  const { data, error } = await (supabase as any).rpc("get_my_workflow_requests_paginated", {
    p_filters: filters as Record<string, unknown>,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(100, Math.max(1, filters.pageSize || 20));
    if (!userId) {
      return { data: [], totalCount: 0, page, pageSize };
    }
    const fallback = await sessionRequests(userId, "mine", filters);
    return { ...fallback, data: fallback.data.map(normalizeServiceRequestType) };
  }

  const res = data as {
    data: ServiceRequest[];
    total_count: number;
    page: number;
    page_size: number;
  };

  return {
    data: (res?.data || []).map(normalizeServiceRequestType),
    totalCount: res?.total_count || 0,
    page: res?.page || 1,
    pageSize: res?.page_size || 20,
  };
}

export async function fetchWorkflowRequestDetailRecord(
  id: string,
): Promise<ServiceRequest> {
  const { data, error } = await (supabase as any).rpc("get_workflow_request_detail", {
    p_request_id: id,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: reqRow, error: reqErr } = await supabase
      .from("requests")
      .select(
        "id, reference, employee_id, type, status, start_date, end_date, days, amount, reason, decision_note, decided_at, created_at, current_step_index, total_steps, current_approver_role",
      )
      .eq("id", id)
      .maybeSingle();

    if (reqErr) throw new Error(reqErr.message);
    if (!reqRow) {
      throw new Error("الطلب غير موجود أو غير مصرح بالوصول إليه");
    }

    const [empRes, timelineRes] = await Promise.all([
      supabase
        .from("employees")
        .select("id, full_name, first_name_ar, last_name_ar, job_title, department_id")
        .eq("id", reqRow.employee_id)
        .maybeSingle(),
      supabase
        .from("request_timeline")
        .select("id, request_id, step_number, actor_id, actor_name, actor_role, action, note, created_at")
        .eq("request_id", id)
        .order("created_at", { ascending: true }),
    ]);

    let departmentName: string | undefined;
    if (empRes.data?.department_id) {
      const { data: deptRow } = await supabase
        .from("departments")
        .select("name")
        .eq("id", empRes.data.department_id)
        .maybeSingle();
      departmentName = deptRow?.name || undefined;
    }

    const requesterName =
      empRes.data?.full_name ||
      `${empRes.data?.first_name_ar ?? ""} ${empRes.data?.last_name_ar ?? ""}`.trim() ||
      "موظف";

    const status = (
      reqRow.status === "pending" ? "pending_approval" : reqRow.status
    ) as ServiceRequest["status"];

    return {
      id: reqRow.id,
      referenceNo: reqRow.reference || "",
      reference: reqRow.reference || "",
      employeeId: reqRow.employee_id,
      requesterId: reqRow.employee_id,
      requesterName,
      requesterJobTitle: empRes.data?.job_title || undefined,
      departmentName,
      type: mapBaselineRequestTypeToCategory(reqRow.type),
      status,
      currentStepIndex: Number(reqRow.current_step_index ?? 1),
      totalSteps: Number(reqRow.total_steps ?? 1),
      currentApproverRole: reqRow.current_approver_role || undefined,
      submittedAt: reqRow.created_at,
      createdAt: reqRow.created_at,
      updatedAt: reqRow.decided_at || reqRow.created_at,
      decisionNote: reqRow.decision_note || undefined,
      payload: {
        reason: reqRow.reason,
        amount: reqRow.amount,
        startDate: reqRow.start_date,
        endDate: reqRow.end_date,
        totalDays: reqRow.days,
        decisionNote: reqRow.decision_note,
        decidedAt: reqRow.decided_at,
      },
      timeline: (timelineRes.data ?? []).map((t) => ({
        id: t.id,
        stepNumber: Number(t.step_number ?? 1),
        actorId: t.actor_id || "",
        actorName: t.actor_name || "النظام",
        actorRole: t.actor_role || "النظام",
        action: (t.action as ServiceRequest["timeline"][number]["action"]) || "submitted",
        note: t.note || undefined,
        timestamp: t.created_at,
      })),
    };
  }

  return data as unknown as ServiceRequest;
}

export async function fetchApprovalChainsRecord(
  filters: { companyId?: string; status?: string } = {},
): Promise<ApprovalChain[]> {
  let query = (supabase as any)
    .from("approval_chains")
    .select("*")
    .order("created_at", { ascending: false });

  if (filters.status) {
    query = query.eq("status", filters.status);
  } else {
    query = query.neq("status", "archived");
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data || []).map((row: any) => ({
    id: row.id,
    requestType: row.request_type as RequestCategory,
    nameAr: row.name_ar,
    nameEn: row.name_en || row.name_ar,
    scopeType: row.scope_type as ApprovalChain["scopeType"],
    scopeValues: Array.isArray(row.scope_values) ? (row.scope_values as string[]) : [],
    steps: Array.isArray(row.steps) ? (row.steps as ApprovalChain["steps"]) : [],
    isDefault: Boolean(row.is_default),
    status: row.status as ApprovalChain["status"],
    version: row.version ?? 1,
    priority: row.priority ?? 100,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    departmentId: row.department_id,
    description: row.description,
  }));
}

export async function fetchApprovalChainDetailRecord(id: string): Promise<ApprovalChain | null> {
  const { data, error } = await (supabase as any)
    .from("approval_chains")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  return {
    id: data.id,
    requestType: data.request_type as RequestCategory,
    nameAr: data.name_ar,
    nameEn: data.name_en || data.name_ar,
    scopeType: data.scope_type as ApprovalChain["scopeType"],
    scopeValues: Array.isArray(data.scope_values) ? (data.scope_values as string[]) : [],
    steps: Array.isArray(data.steps) ? (data.steps as ApprovalChain["steps"]) : [],
    isDefault: Boolean(data.is_default),
    status: data.status as ApprovalChain["status"],
    version: data.version ?? 1,
    priority: data.priority ?? 100,
    effectiveFrom: data.effective_from,
    effectiveTo: data.effective_to,
    departmentId: data.department_id,
    description: data.description,
  };
}

export async function fetchMyDelegationsRecord(): Promise<DelegationRule[]> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return [];

  const { data: emp } = await supabase
    .from("employees")
    .select("id")
    .eq("user_id", user.user.id)
    .maybeSingle();

  if (!emp) return [];

  const { data, error } = await (supabase as any)
    .from("delegation_rules")
    .select("*, delegator:delegator_id(id, full_name, first_name_ar, last_name_ar), delegate:delegate_id(id, full_name, first_name_ar, last_name_ar)")
    .or(`delegator_id.eq.${emp.id},delegate_id.eq.${emp.id}`)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return (data || []).map((row: any) => ({
    id: row.id,
    delegatorId: row.delegator_id,
    delegatorName: row.delegator?.full_name || `${row.delegator?.first_name_ar ?? ""} ${row.delegator?.last_name_ar ?? ""}`.trim() || "المدير",
    delegateId: row.delegate_id,
    delegateName: row.delegate?.full_name || `${row.delegate?.first_name_ar ?? ""} ${row.delegate?.last_name_ar ?? ""}`.trim() || "المفوض",
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason || "",
    status: row.status,
    scope: row.scope,
    createdAt: row.created_at,
  }));
}

export async function fetchDelegationsAdminRecord(
  filters: { companyId?: string } = {},
): Promise<DelegationRule[]> {
  let query = (supabase as any)
    .from("delegation_rules")
    .select("*, delegator:delegator_id(id, full_name, first_name_ar, last_name_ar), delegate:delegate_id(id, full_name, first_name_ar, last_name_ar)")
    .order("created_at", { ascending: false });

  if (filters.companyId) {
    query = query.eq("company_id", filters.companyId);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data || []).map((row: any) => ({
    id: row.id,
    delegatorId: row.delegator_id,
    delegatorName: row.delegator?.full_name || `${row.delegator?.first_name_ar ?? ""} ${row.delegator?.last_name_ar ?? ""}`.trim() || "المدير",
    delegateId: row.delegate_id,
    delegateName: row.delegate?.full_name || `${row.delegate?.first_name_ar ?? ""} ${row.delegate?.last_name_ar ?? ""}`.trim() || "المفوض",
    startDate: row.start_date,
    endDate: row.end_date,
    reason: row.reason || "",
    status: row.status,
    scope: row.scope,
    createdAt: row.created_at,
  }));
}

export async function fetchWorkflowKpisRecord(
  companyId?: string,
): Promise<WorkflowKpis> {
  const { data, error } = await (supabase as any).rpc("get_workflow_kpis", {
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }
    const { data: authData } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (!userId) {
      return {
        inboxPending: 0,
        myPending: 0,
        myApproved: 0,
        myRejected: 0,
        myReturned: 0,
        overdueCount: 0,
      };
    }

    const [inboxRes, mineRes] = await Promise.all([
      sessionRequests(userId, "inbox", { page: 1, pageSize: 100 }),
      sessionRequests(userId, "mine", { page: 1, pageSize: 100 }),
    ]);

    const cutoffMs = Date.now() - 48 * 60 * 60 * 1000;
    const overdueCount = inboxRes.data.filter((item) => {
      const ts = Date.parse(item.submittedAt || "");
      return Number.isFinite(ts) && ts < cutoffMs;
    }).length;

    let myPending = 0;
    let myApproved = 0;
    let myRejected = 0;
    let myReturned = 0;
    for (const r of mineRes.data) {
      if (r.status === "pending_approval" || (r.status as string) === "pending") myPending += 1;
      else if (r.status === "approved") myApproved += 1;
      else if (r.status === "rejected") myRejected += 1;
      else if (r.status === "returned") myReturned += 1;
    }

    return {
      inboxPending: inboxRes.totalCount,
      myPending,
      myApproved,
      myRejected,
      myReturned,
      overdueCount,
    };
  }

  return data as unknown as WorkflowKpis;
}

export async function submitWorkflowRequestRecord(payload: {
  requestType: RequestCategory;
  payload: Record<string, unknown>;
  onBehalfOfEmployeeId?: string;
  idempotencyKey?: string;
}): Promise<{ ok: boolean; requestId: string; reference: string; totalSteps: number }> {
  const { data, error } = await (supabase as any).rpc("submit_workflow_request", {
    p_request_type: payload.requestType,
    p_payload: payload.payload,
    p_on_behalf_of_employee_id: payload.onBehalfOfEmployeeId || null,
    p_idempotency_key: payload.idempotencyKey || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يلزم تسجيل الدخول لتقديم الطلب");
    }

    const empQuery = payload.onBehalfOfEmployeeId
      ? supabase
          .from("employees")
          .select("id, user_id, company_id, department_id, manager_id, full_name")
          .eq("id", payload.onBehalfOfEmployeeId)
          .maybeSingle()
      : supabase
          .from("employees")
          .select("id, user_id, company_id, department_id, manager_id, full_name")
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle();

    const { data: requesterEmp, error: empErr } = await empQuery;
    if (empErr) throw new Error(empErr.message);
    if (!requesterEmp?.id) {
      throw new Error("تعذر العثور على سجل الموظف لتقديم الطلب");
    }

    const dbRequestType = mapCategoryToBaselineRequestType(payload.requestType);
    const { data: chains, error: chainErr } = await supabase
      .from("approval_chains")
      .select("*")
      .eq("status", "active")
      .in("request_type", Array.from(new Set([payload.requestType, dbRequestType])))
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false });

    if (chainErr) throw new Error(chainErr.message);
    const matchedChain = (chains ?? []).find((c) => Array.isArray(c.steps) && c.steps.length > 0);
    if (!matchedChain) {
      throw new Error("لم يتم إعداد مسار اعتماد صالح لهذا النوع من الطلبات");
    }

    const rawSteps = (matchedChain.steps as Array<Record<string, unknown>>) ?? [];
    const materializedSteps: Array<{
      stepOrder: number;
      approverRole: string | null;
      approverUserId: string | null;
    }> = [];

    for (let i = 0; i < rawSteps.length; i += 1) {
      const resolved = await resolveFallbackApproverForStep(rawSteps[i], requesterEmp);
      materializedSteps.push({
        stepOrder: Number(rawSteps[i].sequence ?? i + 1),
        approverRole: resolved.approverRole,
        approverUserId: resolved.approverUserId,
      });
    }

    const body = payload.payload ?? {};
    const startDate =
      typeof body.startDate === "string" && body.startDate ? body.startDate : null;
    const endDate = typeof body.endDate === "string" && body.endDate ? body.endDate : null;
    const rawDays = body.days ?? body.totalDays;
    const days =
      rawDays !== undefined && rawDays !== null && Number.isFinite(Number(rawDays))
        ? Math.max(1, Math.round(Number(rawDays)))
        : null;
    const rawAmount = body.amount;
    const amount =
      rawAmount !== undefined && rawAmount !== null && Number.isFinite(Number(rawAmount))
        ? Number(rawAmount)
        : null;
    const reason = typeof body.reason === "string" ? body.reason : null;

    const { data: insertedReq, error: insertErr } = await (supabase as any)
      .from("requests")
      .insert({
        employee_id: requesterEmp.id,
        type: dbRequestType,
        status: "pending",
        start_date: startDate,
        end_date: endDate,
        days,
        amount,
        reason,
        created_by: userId,
        current_step_index: 1,
        total_steps: materializedSteps.length,
        current_approver_role: materializedSteps[0]?.approverRole ?? null,
      })
      .select("id, reference, total_steps")
      .single();

    if (insertErr) {
      if (String(insertErr.code ?? "") === "22P02") {
        throw new Error(
          "نوع الطلب غير مفعّل في قاعدة البيانات الحالية؛ يلزم تشغيل ترحيل محرك سير العمل.",
        );
      }
      throw new Error(insertErr.message);
    }

    if (materializedSteps.length > 0) {
      const { error: stepsErr } = await supabase.from("approval_steps").insert(
        materializedSteps.map((s, idx) => ({
          request_id: insertedReq.id,
          step_order: s.stepOrder,
          status: idx === 0 ? "pending" : "waiting",
          approver_role: s.approverRole,
          approver_user_id: s.approverUserId,
        })),
      );
      if (stepsErr) throw new Error(stepsErr.message);
    }

    await supabase.from("request_timeline").insert({
      request_id: insertedReq.id,
      step_number: 1,
      actor_id: userId,
      actor_name: requesterEmp.full_name || "موظف",
      actor_role: "employee",
      action: "submitted",
      note: reason,
    });

    return {
      ok: true,
      requestId: insertedReq.id,
      reference: insertedReq.reference || "",
      totalSteps: Number(insertedReq.total_steps ?? materializedSteps.length),
    };
  }

  const res = data as any;
  return {
    ok: true,
    requestId: res.request_id,
    reference: res.reference,
    totalSteps: res.total_steps,
  };
}

export async function decideWorkflowRequestRecord(payload: {
  requestId: string;
  decision: "approved" | "rejected" | "returned";
  note: string;
  internalNote?: string;
  idempotencyKey?: string;
}): Promise<{ ok: boolean; status: string; step: number; isFinal: boolean }> {
  const { data, error } = await (supabase as any).rpc("decide_workflow_request", {
    p_request_id: payload.requestId,
    p_decision: payload.decision,
    p_note: payload.note,
    p_internal_note: payload.internalNote || null,
    p_idempotency_key: payload.idempotencyKey || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يلزم تسجيل الدخول لمعالجة الطلب");
    }

    const { data: reqRow, error: reqErr } = await supabase
      .from("requests")
      .select("id, employee_id, status, current_step_index, total_steps")
      .eq("id", payload.requestId)
      .maybeSingle();

    if (reqErr) throw new Error(reqErr.message);
    if (!reqRow) throw new Error("الطلب غير موجود");
    if (reqRow.status !== "pending" && (reqRow.status as string) !== "pending_approval") {
      throw new Error("تمت معالجة هذا الطلب مسبقاً");
    }

    const [requesterRes, callerRes, stepsRes] = await Promise.all([
      supabase
        .from("employees")
        .select("id, user_id, company_id")
        .eq("id", reqRow.employee_id)
        .maybeSingle(),
      supabase
        .from("employees")
        .select("id, user_id, company_id, full_name")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("approval_steps")
        .select("id, step_order, status, approver_role, approver_user_id")
        .eq("request_id", payload.requestId)
        .order("step_order", { ascending: true }),
    ]);

    if (requesterRes.error) throw new Error(requesterRes.error.message);
    if (stepsRes.error) throw new Error(stepsRes.error.message);

    const requester = requesterRes.data;
    const callerEmp = callerRes.data;

    if (requester?.user_id === userId) {
      throw new Error("لا يمكن لمقدم الطلب اعتماد طلبه بنفسه");
    }
    if (
      requester?.company_id &&
      callerEmp?.company_id &&
      requester.company_id !== callerEmp.company_id
    ) {
      throw new Error("Cross-Tenant Access Denied");
    }

    const steps = stepsRes.data ?? [];
    const currentStep =
      steps.find(
        (s) => s.step_order === reqRow.current_step_index && s.status === "pending",
      ) ?? steps.find((s) => s.status === "pending");

    let isAuthorized = false;
    let actedAsDelegate = false;

    if (currentStep) {
      if (currentStep.approver_user_id === userId) {
        isAuthorized = true;
      } else if (currentStep.approver_user_id && callerEmp?.id) {
        const { data: delegatorEmp } = await supabase
          .from("employees")
          .select("id")
          .eq("user_id", currentStep.approver_user_id)
          .limit(1)
          .maybeSingle();
        if (delegatorEmp?.id) {
          const today = new Date().toISOString().slice(0, 10);
          const { data: activeDel } = await supabase
            .from("delegation_rules")
            .select("id")
            .eq("delegator_id", delegatorEmp.id)
            .eq("delegate_id", callerEmp.id)
            .eq("status", "active")
            .lte("start_date", today)
            .gte("end_date", today)
            .limit(1)
            .maybeSingle();
          if (activeDel?.id) {
            isAuthorized = true;
            actedAsDelegate = true;
          }
        }
      } else if (!currentStep.approver_user_id && currentStep.approver_role) {
        const { data: roleMatch } = await (supabase as any)
          .from("user_roles")
          .select("id")
          .eq("user_id", userId)
          .eq("role", currentStep.approver_role)
          .limit(1)
          .maybeSingle();
        if (roleMatch?.id) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      throw new Error("غير مصرح لك باتخاذ قرار على هذا الطلب");
    }

    const now = new Date().toISOString();
    const stepOrder = currentStep?.step_order ?? reqRow.current_step_index ?? 1;

    if (currentStep) {
      const { error: stepUpdErr } = await supabase
        .from("approval_steps")
        .update({
          status: payload.decision,
          acted_by: userId,
          acted_at: now,
          note: payload.note || null,
        })
        .eq("id", currentStep.id);
      if (stepUpdErr) throw new Error(stepUpdErr.message);
    }

    let nextStatus: string = payload.decision;
    let isFinal = true;

    if (payload.decision === "approved") {
      const nextStep = steps.find((s) => s.step_order > stepOrder && s.status !== "approved");
      if (nextStep) {
        isFinal = false;
        nextStatus = "pending_approval";
        const { error: nextStepErr } = await supabase
          .from("approval_steps")
          .update({ status: "pending" })
          .eq("id", nextStep.id);
        if (nextStepErr) throw new Error(nextStepErr.message);

        const { error: reqUpdErr } = await supabase
          .from("requests")
          .update({
            current_step_index: nextStep.step_order,
            current_approver_role: nextStep.approver_role ?? null,
          })
          .eq("id", payload.requestId);
        if (reqUpdErr) throw new Error(reqUpdErr.message);
      } else {
        const { error: reqUpdErr } = await supabase
          .from("requests")
          .update({
            status: "approved",
            decision_note: payload.note || null,
            decided_by: userId,
            decided_at: now,
          })
          .eq("id", payload.requestId);
        if (reqUpdErr) throw new Error(reqUpdErr.message);
      }
    } else {
      isFinal = payload.decision === "rejected";
      const { error: reqUpdErr } = await supabase
        .from("requests")
        .update({
          status: payload.decision,
          decision_note: payload.note || null,
          decided_by: userId,
          decided_at: now,
        })
        .eq("id", payload.requestId);
      if (reqUpdErr) throw new Error(reqUpdErr.message);
    }

    await supabase.from("request_timeline").insert({
      request_id: payload.requestId,
      step_number: stepOrder,
      actor_id: userId,
      actor_name: callerEmp?.full_name || "معتمد",
      actor_role: actedAsDelegate
        ? "delegate"
        : currentStep?.approver_role || "approver",
      action: payload.decision,
      note: actedAsDelegate
        ? `[تفويض] ${payload.note || ""}`.trim()
        : payload.note || null,
    });

    return {
      ok: true,
      status: nextStatus,
      step: stepOrder,
      isFinal,
    };
  }

  const res = data as any;
  return {
    ok: true,
    status: res.status,
    step: res.step,
    isFinal: res.is_final,
  };
}

export async function resubmitWorkflowRequestRecord(payload: {
  requestId: string;
  payload: Record<string, unknown>;
  note?: string;
}): Promise<{ ok: boolean; requestId: string; reference: string; revision: number }> {
  const { data, error } = await (supabase as any).rpc("resubmit_workflow_request", {
    p_request_id: payload.requestId,
    p_payload: payload.payload,
    p_note: payload.note || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يلزم تسجيل الدخول لإعادة تقديم الطلب");
    }

    const { data: reqRow, error: reqErr } = await supabase
      .from("requests")
      .select("id, reference, employee_id, status")
      .eq("id", payload.requestId)
      .maybeSingle();

    if (reqErr) throw new Error(reqErr.message);
    if (!reqRow) throw new Error("الطلب غير موجود");
    if (reqRow.status !== "returned") {
      throw new Error("يمكن إعادة تقديم الطلبات المعادة للتعديل فقط");
    }

    const { data: empRow } = await supabase
      .from("employees")
      .select("id, user_id, full_name")
      .eq("id", reqRow.employee_id)
      .maybeSingle();
    if (!empRow || empRow.user_id !== userId) {
      throw new Error("غير مصرح لك بإعادة تقديم هذا الطلب");
    }

    const body = payload.payload ?? {};
    const updates: {
      status: "pending";
      current_step_index: number;
      decision_note: null;
      decided_by: null;
      decided_at: null;
      reason?: string;
      start_date?: string;
      end_date?: string;
      days?: number;
      amount?: number;
    } = {
      status: "pending",
      current_step_index: 1,
      decision_note: null,
      decided_by: null,
      decided_at: null,
    };
    if (typeof body.reason === "string") updates.reason = body.reason;
    if (typeof body.startDate === "string") updates.start_date = body.startDate;
    if (typeof body.endDate === "string") updates.end_date = body.endDate;
    if (body.days !== undefined && body.days !== null) {
      updates.days = Math.max(1, Math.round(Number(body.days)));
    }
    if (body.amount !== undefined && body.amount !== null) {
      updates.amount = Number(body.amount);
    }

    const { error: updErr } = await supabase
      .from("requests")
      .update(updates)
      .eq("id", payload.requestId);
    if (updErr) throw new Error(updErr.message);

    const { data: existingSteps } = await supabase
      .from("approval_steps")
      .select("id, step_order")
      .eq("request_id", payload.requestId)
      .order("step_order", { ascending: true });

    for (const s of existingSteps ?? []) {
      await supabase
        .from("approval_steps")
        .update({
          status: s.step_order === 1 ? "pending" : "waiting",
          acted_at: null,
          acted_by: null,
          note: null,
        })
        .eq("id", s.id);
    }

    await supabase.from("request_timeline").insert({
      request_id: payload.requestId,
      step_number: 1,
      actor_id: userId,
      actor_name: empRow.full_name || "موظف",
      actor_role: "employee",
      action: "resubmitted",
      note: payload.note || null,
    });

    return {
      ok: true,
      requestId: reqRow.id,
      reference: reqRow.reference || "",
      revision: 2,
    };
  }

  const res = data as any;
  return {
    ok: true,
    requestId: res.request_id,
    reference: res.reference,
    revision: res.revision,
  };
}

export async function withdrawWorkflowRequestRecord(payload: {
  requestId: string;
  reason: string;
}): Promise<{ ok: boolean; requestId: string; status: string }> {
  const { data, error } = await (supabase as any).rpc("withdraw_workflow_request", {
    p_request_id: payload.requestId,
    p_reason: payload.reason,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يلزم تسجيل الدخول لسحب الطلب");
    }

    const { data: reqRow, error: reqErr } = await supabase
      .from("requests")
      .select("id, employee_id, status")
      .eq("id", payload.requestId)
      .maybeSingle();

    if (reqErr) throw new Error(reqErr.message);
    if (!reqRow) throw new Error("الطلب غير موجود");
    if (reqRow.status === "approved" || reqRow.status === "rejected") {
      throw new Error("لا يمكن سحب طلب تمت معالجته نهائياً");
    }

    const { data: empRow } = await supabase
      .from("employees")
      .select("id, user_id, full_name")
      .eq("id", reqRow.employee_id)
      .maybeSingle();
    if (!empRow || empRow.user_id !== userId) {
      throw new Error("غير مصرح لك بسحب هذا الطلب");
    }

    const now = new Date().toISOString();
    let finalStatus = "cancelled";
    let updRes = await (supabase as any)
      .from("requests")
      .update({
        status: "cancelled",
        decision_note: payload.reason,
        decided_by: userId,
        decided_at: now,
      })
      .eq("id", payload.requestId);

    if (updRes.error && String(updRes.error.code ?? "") === "22P02") {
      finalStatus = "rejected";
      updRes = await supabase
        .from("requests")
        .update({
          status: "rejected",
          decision_note: payload.reason,
          decided_by: userId,
          decided_at: now,
        })
        .eq("id", payload.requestId);
    }

    if (updRes.error) throw new Error(updRes.error.message);

    await supabase
      .from("approval_steps")
      .update({ status: "skipped" })
      .eq("request_id", payload.requestId)
      .in("status", ["pending", "waiting"]);

    await supabase.from("request_timeline").insert({
      request_id: payload.requestId,
      step_number: 1,
      actor_id: userId,
      actor_name: empRow.full_name || "موظف",
      actor_role: "employee",
      action: "withdrawn",
      note: payload.reason,
    });

    return {
      ok: true,
      requestId: payload.requestId,
      status: finalStatus,
    };
  }

  const res = data as any;
  return {
    ok: true,
    requestId: res.request_id,
    status: res.status,
  };
}

export async function createDelegationRuleAtomicRecord(payload: {
  delegateId: string;
  startDate: string;
  endDate: string;
  scope: string;
  requestTypes?: string[];
  reason?: string;
}): Promise<{ ok: boolean; id: string }> {
  const { data, error } = await (supabase as any).rpc("create_delegation_rule_atomic", {
    p_delegate_id: payload.delegateId,
    p_start_date: payload.startDate,
    p_end_date: payload.endDate,
    p_scope: payload.scope,
    p_request_types: payload.requestTypes || [],
    p_reason: payload.reason || "",
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authErr || !userId) {
      throw new Error("يلزم تسجيل الدخول لإنشاء تفويض");
    }

    const [delegatorRes, delegateRes] = await Promise.all([
      supabase
        .from("employees")
        .select("id, company_id")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", payload.delegateId)
        .maybeSingle(),
    ]);

    if (delegatorRes.error) throw new Error(delegatorRes.error.message);
    if (delegateRes.error) throw new Error(delegateRes.error.message);
    const delegator = delegatorRes.data;
    const delegate = delegateRes.data;

    if (!delegator?.id) {
      throw new Error("لا يوجد ملف موظف مرتبط بحسابك الحالي");
    }
    if (!delegate?.id) {
      throw new Error("الموظف المفوض غير موجود");
    }
    if (delegator.id === delegate.id) {
      throw new Error("لا يمكن تفويض الصلاحيات لنفسك");
    }
    if (
      delegator.company_id &&
      delegate.company_id &&
      delegator.company_id !== delegate.company_id
    ) {
      throw new Error("Cross-Tenant Delegation Denied");
    }
    if (payload.endDate < payload.startDate) {
      throw new Error("تاريخ نهاية التفويض يجب أن يكون بعد أو يساوي تاريخ البداية");
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("delegation_rules")
      .insert({
        delegator_id: delegator.id,
        delegate_id: delegate.id,
        start_date: payload.startDate,
        end_date: payload.endDate,
        scope: payload.scope || "all_requests",
        reason: payload.reason || "",
        status: "active",
        created_by: userId,
      })
      .select("id")
      .single();

    if (insertErr) throw new Error(insertErr.message);
    return { ok: true, id: inserted.id };
  }

  return { ok: true, id: (data as any).id };
}

export async function revokeDelegationRuleAtomicRecord(
  ruleId: string,
): Promise<{ ok: boolean; id: string; status: string }> {
  const { data, error } = await (supabase as any).rpc("revoke_delegation_rule_atomic", {
    p_rule_id: ruleId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user?.id) {
      throw new Error("يلزم تسجيل الدخول لإلغاء التفويض");
    }

    const { data: updated, error: updErr } = await supabase
      .from("delegation_rules")
      .update({ status: "revoked" })
      .eq("id", ruleId)
      .select("id, status")
      .single();

    if (updErr) throw new Error(updErr.message);
    return { ok: true, id: updated.id, status: updated.status };
  }

  return { ok: true, id: (data as any).id, status: (data as any).status };
}

export const createDelegationRuleRecord = createDelegationRuleAtomicRecord;
export const revokeDelegationRuleRecord = revokeDelegationRuleAtomicRecord;

export async function saveApprovalChainRecord(
  chainData: Record<string, unknown>,
): Promise<{ ok: boolean; id: string; version: number }> {
  const { data, error } = await (supabase as any).rpc("create_approval_chain_versioned", {
    p_chain_data: chainData,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user?.id) {
      throw new Error("يلزم تسجيل الدخول لحفظ مسار الاعتماد");
    }

    const id = (chainData.id as string | undefined) || undefined;
    const rowPayload = {
      request_type: String(chainData.requestType ?? chainData.request_type ?? "leave"),
      name_ar: String(chainData.nameAr ?? chainData.name_ar ?? ""),
      name_en: String(
        chainData.nameEn ?? chainData.name_en ?? chainData.nameAr ?? chainData.name_ar ?? "",
      ),
      scope_type: String(chainData.scopeType ?? chainData.scope_type ?? "all_employees"),
      scope_values: Array.isArray(chainData.scopeValues ?? chainData.scope_values)
        ? ((chainData.scopeValues ?? chainData.scope_values) as any)
        : [],
      steps: Array.isArray(chainData.steps) ? (chainData.steps as any) : [],
      is_default: Boolean(chainData.isDefault ?? chainData.is_default ?? false),
      status: String(chainData.status ?? "active"),
    };

    if (id) {
      const { data: updated, error: updErr } = await supabase
        .from("approval_chains")
        .update(rowPayload)
        .eq("id", id)
        .select("id")
        .single();
      if (updErr) throw new Error(updErr.message);
      return {
        ok: true,
        id: updated.id,
        version: Number(chainData.version ?? 1) + 1,
      };
    }

    const { data: inserted, error: insErr } = await supabase
      .from("approval_chains")
      .insert(rowPayload)
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);
    return { ok: true, id: inserted.id, version: 1 };
  }

  const res = data as any;
  return { ok: true, id: res.id, version: res.version };
}

export async function archiveApprovalChainRecord(
  chainId: string,
): Promise<{ ok: boolean; id: string }> {
  const { data, error } = await (supabase as any).rpc("archive_approval_chain_atomic", {
    p_chain_id: chainId,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    const { data: authData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !authData.user?.id) {
      throw new Error("يلزم تسجيل الدخول لأرشفة مسار الاعتماد");
    }

    let updRes = await supabase
      .from("approval_chains")
      .update({ status: "archived" })
      .eq("id", chainId)
      .select("id")
      .single();

    if (updRes.error && String(updRes.error.code ?? "") === "23514") {
      updRes = await supabase
        .from("approval_chains")
        .update({ status: "inactive" })
        .eq("id", chainId)
        .select("id")
        .single();
    }

    if (updRes.error) throw new Error(updRes.error.message);
    return { ok: true, id: updRes.data.id };
  }

  return { ok: true, id: (data as any).id };
}

export async function bulkDecideWorkflowRequestsRecord(payload: {
  requestIds: string[];
  decision: "approved" | "rejected";
  note: string;
}): Promise<{ ok: boolean; successCount: number; failureCount: number; failures: any[] }> {
  const { data, error } = await (supabase as any).rpc("bulk_decide_workflow_requests", {
    p_request_ids: payload.requestIds,
    p_decision: payload.decision,
    p_note: payload.note,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message);
    }

    let successCount = 0;
    const failures: Array<{ request_id: string; error: string }> = [];
    for (const requestId of payload.requestIds) {
      try {
        await decideWorkflowRequestRecord({
          requestId,
          decision: payload.decision,
          note: payload.note,
        });
        successCount += 1;
      } catch (err) {
        failures.push({
          request_id: requestId,
          error: err instanceof Error ? err.message : "تعذر معالجة الطلب",
        });
      }
    }

    return {
      ok: true,
      successCount,
      failureCount: failures.length,
      failures,
    };
  }

  const res = data as any;
  return {
    ok: true,
    successCount: res.success_count || 0,
    failureCount: res.failure_count || 0,
    failures: res.failures || [],
  };
}

// ----------------------------------------------------------------------------
// Dedicated TanStack Query Hooks (Item 2)
// ----------------------------------------------------------------------------

export function useApprovalInbox(filters: WorkflowRequestFilters = {}) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: [...queryKeys.workflow.inbox(filters as Record<string, unknown>), session?.user.id],
    queryFn: async () => {
      if (!isLive) {
        return {
          data: [],
          totalCount: 0,
          page: filters.page || 1,
          pageSize: filters.pageSize || 20,
        };
      }
      return sessionRequests(session!.user.id, "inbox", filters);
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

export function useMyRequests(filters: WorkflowRequestFilters = {}) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: [...queryKeys.workflow.myRequests(filters as Record<string, unknown>), session?.user.id],
    queryFn: async () => {
      if (!isLive) {
        return {
          data: [],
          totalCount: 0,
          page: filters.page || 1,
          pageSize: filters.pageSize || 20,
        };
      }
      return sessionRequests(session!.user.id, "mine", filters);
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

export function useRequestDetail(id: string | null) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.workflow.request(id || "none"),
    queryFn: async () => {
      if (!id || !isLive) return null;
      return fetchWorkflowRequestDetailRecord(id);
    },
    enabled: Boolean(id) && isLive,
  });
}

export function useApprovalChains(filters: { companyId?: string; status?: string } = {}) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.workflow.chains(filters as Record<string, unknown>),
    queryFn: async () => {
      if (!isLive) return [];
      return fetchApprovalChainsRecord(filters);
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useMyDelegations() {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.workflow.myDelegations(),
    queryFn: async () => {
      if (!isLive) return [];
      return fetchMyDelegationsRecord();
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useDelegationsAdmin(filters: { companyId?: string } = {}) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.workflow.delegations(filters as Record<string, unknown>),
    queryFn: async () => {
      if (!isLive) return [];
      return fetchDelegationsAdminRecord(filters);
    },
    enabled: isLive,
    staleTime: 60_000,
  });
}

export function useWorkflowKpis(companyId?: string) {
  const { session } = useAuth();
  const isLive = Boolean(session);

  return useQuery({
    queryKey: queryKeys.workflow.kpis(companyId),
    queryFn: async () => {
      if (!isLive) {
        return {
          inboxPending: 0,
          myPending: 0,
          myApproved: 0,
          myRejected: 0,
          myReturned: 0,
          overdueCount: 0,
        };
      }
      return fetchWorkflowKpisRecord(companyId);
    },
    enabled: isLive,
    staleTime: 30_000,
  });
}

// ----------------------------------------------------------------------------
// Mutation Hook with Targeted Query Invalidation (Item 2)
// ----------------------------------------------------------------------------

export function useWorkflowEngineMutations() {
  const queryClient = useQueryClient();

  const invalidateWorkflowQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.workflow.all }),
    ]);
  }, [queryClient]);

  const submitRequest = useCallback(
    async (payload: {
      type: RequestCategory;
      payload: Record<string, unknown>;
      onBehalfOfEmployeeId?: string;
    }): Promise<boolean> => {
      try {
        await submitWorkflowRequestRecord({
          requestType: payload.type,
          payload: payload.payload,
          onBehalfOfEmployeeId: payload.onBehalfOfEmployeeId,
        });

        await invalidateWorkflowQueries();
        toast.success("تم إرسال الطلب بنجاح وهو الآن قيد المراجعة والاعتماد");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر إرسال الطلب");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const decideRequest = useCallback(
    async (
      requestId: string,
      decision: "approved" | "rejected" | "returned",
      note: string,
      internalNote?: string,
    ): Promise<boolean> => {
      try {
        await decideWorkflowRequestRecord({
          requestId,
          decision,
          note,
          internalNote,
        });

        await invalidateWorkflowQueries();
        const label =
          decision === "approved" ? "تم اعتماد الطلب بنجاح" : decision === "rejected" ? "تم رفض الطلب" : "تمت إعادة الطلب للاستكمال";
        toast.success(label);
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر معالجة الطلب");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const resubmitRequest = useCallback(
    async (
      requestId: string,
      payload: Record<string, unknown>,
      note?: string,
    ): Promise<boolean> => {
      try {
        await resubmitWorkflowRequestRecord({
          requestId,
          payload,
          note,
        });

        await invalidateWorkflowQueries();
        toast.success("تمت إعادة تقديم الطلب للمراجعة بنجاح");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر إعادة تقديم الطلب");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const withdrawRequest = useCallback(
    async (requestId: string, reason: string): Promise<boolean> => {
      try {
        await withdrawWorkflowRequestRecord({
          requestId,
          reason,
        });

        await invalidateWorkflowQueries();
        toast.success("تم سحب الطلب بنجاح");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر سحب الطلب");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const createDelegation = useCallback(
    async (rule: {
      delegateId: string;
      startDate: string;
      endDate: string;
      scope: string;
      requestTypes?: string[];
      reason?: string;
    }): Promise<boolean> => {
      try {
        await createDelegationRuleAtomicRecord(rule);
        await invalidateWorkflowQueries();
        toast.success("تم تفعيل التفويض بنجاح");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر تفعيل التفويض");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const revokeDelegation = useCallback(
    async (ruleId: string): Promise<boolean> => {
      try {
        await revokeDelegationRuleAtomicRecord(ruleId);
        await invalidateWorkflowQueries();
        toast.success("تم إلغاء التفويض بنجاح");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر إلغاء التفويض");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const saveChain = useCallback(
    async (chainData: Record<string, unknown>): Promise<boolean> => {
      try {
        await saveApprovalChainRecord(chainData);
        await invalidateWorkflowQueries();
        toast.success("تم حفظ وتفعيل مسار الاعتماد بنجاح");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر حفظ مسار الاعتماد");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const archiveChain = useCallback(
    async (chainId: string): Promise<boolean> => {
      try {
        await archiveApprovalChainRecord(chainId);
        await invalidateWorkflowQueries();
        toast.success("تم أرشفة مسار الاعتماد");
        return true;
      } catch (err: any) {
        toast.error(err.message || "تعذر أرشفة مسار الاعتماد");
        return false;
      }
    },
    [invalidateWorkflowQueries],
  );

  const bulkDecide = useCallback(
    async (
      requestIds: string[],
      decision: "approved" | "rejected",
      note: string,
    ): Promise<{ ok: boolean; successCount: number; failureCount: number }> => {
      try {
        const res = await bulkDecideWorkflowRequestsRecord({
          requestIds,
          decision,
          note,
        });

        await invalidateWorkflowQueries();
        if (res.failureCount > 0) {
          toast.warning(`تمت معالجة ${res.successCount} طلبات بنجاح، وفشل ${res.failureCount} طلبات`);
        } else {
          toast.success(`تم اعتماد ${res.successCount} طلبات بنجاح`);
        }
        return { ok: true, successCount: res.successCount, failureCount: res.failureCount };
      } catch (err: any) {
        toast.error(err.message || "تعذر تنفيذ الاعتماد المجمع");
        return { ok: false, successCount: 0, failureCount: requestIds.length };
      }
    },
    [invalidateWorkflowQueries],
  );

  return {
    submitRequest,
    decideRequest,
    resubmitRequest,
    withdrawRequest,
    createDelegation,
    revokeDelegation,
    saveChain,
    archiveChain,
    bulkDecide,
  };
}
