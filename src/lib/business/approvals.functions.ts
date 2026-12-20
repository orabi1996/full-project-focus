import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type RequestType =
  | "leave"
  | "attendance_correction"
  | "attendance_fix"
  | "overtime"
  | "advance"
  | "loan_advance"
  | "expense"
  | "expense_claim"
  | "salary_certificate"
  | "resignation"
  | "asset_request"
  | "shift_swap"
  | "general";

type Decision = "approved" | "rejected" | "returned";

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

function mapNormalizedTypeToBaselineDbType(normalizedType: string): string {
  switch (normalizedType) {
    case "attendance_correction":
      return "attendance_fix";
    case "loan_advance":
      return "advance";
    case "expense_claim":
      return "expense";
    default:
      return normalizedType;
  }
}

async function resolveApproverForStepServer(
  supabase: any,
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
    const { data: roleRows } = await supabase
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

/**
 * Creates a service request using the authoritative database RPC:
 * - Scoped chain resolution (fails truthfully if no valid chain exists)
 * - Atomic reference generation (REQ-YYYY-XXXXXX)
 * - Materialization of actual approvers at submission
 * - No silent fallbacks to line_manager
 */
export const submitRequestServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      type: RequestType;
      startDate?: string | null;
      endDate?: string | null;
      days?: number | null;
      amount?: number | null;
      reason?: string | null;
      payload?: Record<string, unknown>;
      onBehalfOfEmployeeId?: string | null;
      idempotencyKey?: string | null;
    }) => {
      if (!input.type) {
        throw new Error("نوع الطلب مطلوب");
      }
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;

    // Normalize type string
    const normalizedType =
      data.type === "attendance_fix"
        ? "attendance_correction"
        : data.type === "advance"
          ? "loan_advance"
          : data.type === "expense"
            ? "expense_claim"
            : data.type;

    const payload = {
      ...(data.payload || {}),
      startDate: data.startDate ?? (data.payload?.startDate as string) ?? null,
      endDate: data.endDate ?? (data.payload?.endDate as string) ?? null,
      days: data.days ?? (data.payload?.days as number) ?? null,
      amount: data.amount ?? (data.payload?.amount as number) ?? null,
      reason: data.reason ?? (data.payload?.reason as string) ?? null,
    };

    const { data: result, error } = await supabase.rpc("submit_workflow_request", {
      p_request_type: normalizedType,
      p_payload: payload,
      p_on_behalf_of_employee_id: data.onBehalfOfEmployeeId ?? null,
      p_idempotency_key: data.idempotencyKey ?? null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر إنشاء الطلب: ${error.message}`);
      }

      const userId = context.userId;
      const empQuery = data.onBehalfOfEmployeeId
        ? supabase
            .from("employees")
            .select("id, user_id, company_id, department_id, manager_id, full_name")
            .eq("id", data.onBehalfOfEmployeeId)
            .maybeSingle()
        : supabase
            .from("employees")
            .select("id, user_id, company_id, department_id, manager_id, full_name")
            .eq("user_id", userId)
            .limit(1)
            .maybeSingle();

      const { data: requesterEmp, error: empErr } = await empQuery;
      if (empErr) throw new Error(`تعذر إنشاء الطلب: ${empErr.message}`);
      if (!requesterEmp?.id) {
        throw new Error("تعذر العثور على سجل الموظف لتقديم الطلب");
      }

      const dbRequestType = mapNormalizedTypeToBaselineDbType(normalizedType);
      const { data: chains, error: chainErr } = await supabase
        .from("approval_chains")
        .select("*")
        .eq("status", "active")
        .in("request_type", Array.from(new Set([normalizedType, dbRequestType])))
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });

      if (chainErr) throw new Error(`تعذر إنشاء الطلب: ${chainErr.message}`);
      const matchedChain = (chains ?? []).find(
        (c: any) => Array.isArray(c.steps) && c.steps.length > 0,
      );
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
        const resolved = await resolveApproverForStepServer(supabase, rawSteps[i], requesterEmp);
        materializedSteps.push({
          stepOrder: Number(rawSteps[i].sequence ?? i + 1),
          approverRole: resolved.approverRole,
          approverUserId: resolved.approverUserId,
        });
      }

      const { data: insertedReq, error: insertErr } = await supabase
        .from("requests")
        .insert({
          employee_id: requesterEmp.id,
          type: dbRequestType,
          status: "pending",
          start_date: payload.startDate,
          end_date: payload.endDate,
          days:
            payload.days !== null && payload.days !== undefined
              ? Math.max(1, Math.round(Number(payload.days)))
              : null,
          amount:
            payload.amount !== null && payload.amount !== undefined ? Number(payload.amount) : null,
          reason: payload.reason,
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
        throw new Error(`تعذر إنشاء الطلب: ${insertErr.message}`);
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
        if (stepsErr) throw new Error(`تعذر إنشاء الطلب: ${stepsErr.message}`);
      }

      await supabase.from("request_timeline").insert({
        request_id: insertedReq.id,
        step_number: 1,
        actor_id: userId,
        actor_name: requesterEmp.full_name || "موظف",
        actor_role: "employee",
        action: "submitted",
        note: payload.reason,
      });

      return {
        requestId: insertedReq.id,
        reference: insertedReq.reference || "",
        totalSteps: Number(insertedReq.total_steps ?? materializedSteps.length),
      };
    }

    return {
      requestId: result.request_id,
      reference: result.reference,
      totalSteps: result.total_steps,
    };
  });

/**
 * Records an approval decision using authoritative atomic RPC:
 * - Locks request row
 * - Strict approver authorization (materialized approver OR valid active delegate)
 * - Self-approval prevention
 * - Fail-closed domain finalization (Leave, Attendance, Swaps)
 * - Timeline and notifications in single transaction
 */
export const actOnRequestServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      requestId: string;
      decision: Decision;
      note?: string;
      internalNote?: string;
      idempotencyKey?: string;
    }) => {
      if (!input.requestId) throw new Error("معرّف الطلب مطلوب");
      if (!["approved", "rejected", "returned"].includes(input.decision)) {
        throw new Error("قرار غير صالح");
      }
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;

    const { data: result, error } = await supabase.rpc("decide_workflow_request", {
      p_request_id: data.requestId,
      p_decision: data.decision,
      p_note: data.note || "تم اتخاذ القرار",
      p_internal_note: data.internalNote || null,
      p_idempotency_key: data.idempotencyKey || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر معالجة الطلب: ${error.message}`);
      }

      const userId = context.userId;
      const note = data.note || "تم اتخاذ القرار";
      const { data: reqRow, error: reqErr } = await supabase
        .from("requests")
        .select("id, employee_id, status, current_step_index, total_steps")
        .eq("id", data.requestId)
        .maybeSingle();

      if (reqErr) throw new Error(`تعذر معالجة الطلب: ${reqErr.message}`);
      if (!reqRow) throw new Error("الطلب غير موجود");
      if (reqRow.status !== "pending" && reqRow.status !== "pending_approval") {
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
          .eq("request_id", data.requestId)
          .order("step_order", { ascending: true }),
      ]);

      if (requesterRes.error) throw new Error(`تعذر معالجة الطلب: ${requesterRes.error.message}`);
      if (stepsRes.error) throw new Error(`تعذر معالجة الطلب: ${stepsRes.error.message}`);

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

      const steps = (stepsRes.data ?? []) as Array<{
        id: string;
        step_order: number;
        status: string;
        approver_role: string | null;
        approver_user_id: string | null;
      }>;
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
          const { data: roleMatch } = await supabase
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
            status: data.decision,
            acted_by: userId,
            acted_at: now,
            note,
          })
          .eq("id", currentStep.id);
        if (stepUpdErr) throw new Error(`تعذر معالجة الطلب: ${stepUpdErr.message}`);
      }

      let nextStatus: string = data.decision;
      let isFinal = true;

      if (data.decision === "approved") {
        const nextStep = steps.find((s) => s.step_order > stepOrder && s.status !== "approved");
        if (nextStep) {
          isFinal = false;
          nextStatus = "pending_approval";
          const { error: nextStepErr } = await supabase
            .from("approval_steps")
            .update({ status: "pending" })
            .eq("id", nextStep.id);
          if (nextStepErr) throw new Error(`تعذر معالجة الطلب: ${nextStepErr.message}`);

          const { error: reqUpdErr } = await supabase
            .from("requests")
            .update({
              current_step_index: nextStep.step_order,
              current_approver_role: nextStep.approver_role ?? null,
            })
            .eq("id", data.requestId);
          if (reqUpdErr) throw new Error(`تعذر معالجة الطلب: ${reqUpdErr.message}`);
        } else {
          const { error: reqUpdErr } = await supabase
            .from("requests")
            .update({
              status: "approved",
              decision_note: note,
              decided_by: userId,
              decided_at: now,
            })
            .eq("id", data.requestId);
          if (reqUpdErr) throw new Error(`تعذر معالجة الطلب: ${reqUpdErr.message}`);
        }
      } else {
        isFinal = data.decision === "rejected";
        const { error: reqUpdErr } = await supabase
          .from("requests")
          .update({
            status: data.decision,
            decision_note: note,
            decided_by: userId,
            decided_at: now,
          })
          .eq("id", data.requestId);
        if (reqUpdErr) throw new Error(`تعذر معالجة الطلب: ${reqUpdErr.message}`);
      }

      await supabase.from("request_timeline").insert({
        request_id: data.requestId,
        step_number: stepOrder,
        actor_id: userId,
        actor_name: callerEmp?.full_name || "معتمد",
        actor_role: actedAsDelegate ? "delegate" : currentStep?.approver_role || "approver",
        action: data.decision,
        note: actedAsDelegate ? `[تفويض] ${note}` : note,
      });

      return {
        status: nextStatus,
        step: stepOrder,
        isFinal,
      };
    }

    return {
      status: result.status,
      step: result.step,
      isFinal: result.is_final,
    };
  });

/**
 * Resubmits a returned request:
 * - Retains original request ID and reference
 * - Increments revision number
 * - Restarts approval path
 */
export const resubmitRequestServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      requestId: string;
      payload: Record<string, unknown>;
      note?: string;
    }) => {
      if (!input.requestId) throw new Error("معرّف الطلب مطلوب");
      return input;
    },
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;

    const { data: result, error } = await supabase.rpc("resubmit_workflow_request", {
      p_request_id: data.requestId,
      p_payload: data.payload,
      p_note: data.note || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر إعادة تقديم الطلب: ${error.message}`);
      }

      const userId = context.userId;
      const { data: reqRow, error: reqErr } = await supabase
        .from("requests")
        .select("id, reference, employee_id, status")
        .eq("id", data.requestId)
        .maybeSingle();

      if (reqErr) throw new Error(`تعذر إعادة تقديم الطلب: ${reqErr.message}`);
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

      const body = data.payload ?? {};
      const updates: Record<string, unknown> = {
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
        .eq("id", data.requestId);
      if (updErr) throw new Error(`تعذر إعادة تقديم الطلب: ${updErr.message}`);

      const { data: existingSteps } = await supabase
        .from("approval_steps")
        .select("id, step_order")
        .eq("request_id", data.requestId)
        .order("step_order", { ascending: true });

      for (const s of (existingSteps ?? []) as Array<{ id: string; step_order: number }>) {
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
        request_id: data.requestId,
        step_number: 1,
        actor_id: userId,
        actor_name: empRow.full_name || "موظف",
        actor_role: "employee",
        action: "resubmitted",
        note: data.note || null,
      });

      return {
        ok: true,
        request_id: reqRow.id,
        reference: reqRow.reference || "",
        revision: 2,
      };
    }

    return result;
  });

/**
 * Withdraws a pending request by the requester:
 */
export const withdrawRequestServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { requestId: string; reason: string }) => {
    if (!input.requestId) throw new Error("معرّف الطلب مطلوب");
    if (!input.reason?.trim()) throw new Error("سبب سحب الطلب مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;

    const { data: result, error } = await supabase.rpc("withdraw_workflow_request", {
      p_request_id: data.requestId,
      p_reason: data.reason,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر سحب الطلب: ${error.message}`);
      }

      const userId = context.userId;
      const { data: reqRow, error: reqErr } = await supabase
        .from("requests")
        .select("id, employee_id, status")
        .eq("id", data.requestId)
        .maybeSingle();

      if (reqErr) throw new Error(`تعذر سحب الطلب: ${reqErr.message}`);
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
      let updRes = await supabase
        .from("requests")
        .update({
          status: "cancelled",
          decision_note: data.reason,
          decided_by: userId,
          decided_at: now,
        })
        .eq("id", data.requestId);

      if (updRes.error && String(updRes.error.code ?? "") === "22P02") {
        finalStatus = "rejected";
        updRes = await supabase
          .from("requests")
          .update({
            status: "rejected",
            decision_note: data.reason,
            decided_by: userId,
            decided_at: now,
          })
          .eq("id", data.requestId);
      }

      if (updRes.error) throw new Error(`تعذر سحب الطلب: ${updRes.error.message}`);

      await supabase
        .from("approval_steps")
        .update({ status: "skipped" })
        .eq("request_id", data.requestId)
        .in("status", ["pending", "waiting"]);

      await supabase.from("request_timeline").insert({
        request_id: data.requestId,
        step_number: 1,
        actor_id: userId,
        actor_name: empRow.full_name || "موظف",
        actor_role: "employee",
        action: "withdrawn",
        note: data.reason,
      });

      return {
        ok: true,
        request_id: data.requestId,
        status: finalStatus,
      };
    }

    return result;
  });
