import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertRole } from "./guards";

const HR_ROLES = ["super_admin", "org_admin", "hr_manager"] as const;
const CLEARANCE_ROLES = [
  "super_admin",
  "org_admin",
  "hr_manager",
  "line_manager",
  "finance_officer",
  "payroll_officer",
] as const;

const RESIGNATION_MARKER = "[RESIGNATION] ";

function isMissingRpcOrTableError(
  error: { message?: string; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  const errCode = String(error.code ?? "");
  const errMsg = String(error.message ?? "");
  // Explicitly never bypass authorization (42501) or validation (22023) errors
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

function buildFallbackClearanceItems(
  separationId: string,
  companyId: string,
  employeeId: string,
  assets: any[],
  loans: any[],
) {
  const items: any[] = [];
  for (const asset of assets) {
    items.push({
      id: `${employeeId}::asset::${asset.id}`,
      separationId,
      companyId,
      employeeId,
      category: "assets_return",
      itemKey: `asset_${asset.id}`,
      titleAr: `تسليم عهدة أصل: ${asset.name || asset.name_ar || asset.asset_tag} (${asset.asset_tag})`,
      assignedRole: "it_admin",
      status: "pending",
      assetId: asset.id,
      loanId: null,
      completedBy: null,
      completedAt: null,
      notes: null,
      evidenceUrl: null,
    });
  }
  for (const loan of loans) {
    items.push({
      id: `${employeeId}::loan::${loan.id}`,
      separationId,
      companyId,
      employeeId,
      category: "loans",
      itemKey: `loan_${loan.id}`,
      titleAr: `تسوية رصيد السلفة القائم (${Number(loan.remaining_balance ?? 0)} ر.س)`,
      assignedRole: "finance_officer",
      status: "pending",
      assetId: null,
      loanId: loan.id,
      completedBy: null,
      completedAt: null,
      notes: null,
      evidenceUrl: null,
    });
  }
  for (const def of [
    { key: "hr_interview", category: "hr", titleAr: "المقابلة الختامية وتسليم الهوية والوثائق", assignedRole: "hr_manager" },
    { key: "dept_handover", category: "manager_handover", titleAr: "تسليم المهام والمشاريع لمدير الإدارة", assignedRole: "dept_head" },
    { key: "it_revocation", category: "it_access", titleAr: "إيقاف البريد الإلكتروني وصلاحيات الأنظمة", assignedRole: "it_admin" },
    { key: "finance_clearance", category: "finance", titleAr: "إخلاء الطرف المالي وتسوية العهد والمصروفات", assignedRole: "finance_officer" },
  ]) {
    items.push({
      id: `${employeeId}::std::${def.key}`,
      separationId,
      companyId,
      employeeId,
      category: def.category,
      itemKey: def.key,
      titleAr: def.titleAr,
      assignedRole: def.assignedRole,
      status: "pending",
      assetId: null,
      loanId: null,
      completedBy: null,
      completedAt: null,
      notes: null,
      evidenceUrl: null,
    });
  }
  return items;
}

export const submitResignationServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { lastWorkingDay: string; reason: string; noticeServed?: boolean }) => {
    if (!input?.lastWorkingDay) throw new Error("تاريخ آخر يوم عمل مطلوب");
    if (!input?.reason) throw new Error("سبب الاستقالة مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: res, error } = await supabase.rpc("submit_resignation_atomic", {
      p_last_working_day: data.lastWorkingDay,
      p_reason: data.reason,
      p_notice_served: data.noticeServed ?? true,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر تقديم الاستقالة: ${error.message}`);
      }

      const { data: emp, error: empErr } = await supabase
        .from("employees")
        .select("id, status, metadata")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (empErr) throw new Error(`تعذر قراءة بيانات الموظف: ${empErr.message}`);
      if (!emp) throw new Error("المستخدم ليس له ملف موظف نشط لتقديم الاستقالة");
      if (emp.status !== "active") {
        throw new Error(`الموظف ليس على رأس العمل لتقديم الاستقالة (الحالة الحالية: ${emp.status})`);
      }

      const todayIso = new Date().toISOString().slice(0, 10);
      if (data.lastWorkingDay < todayIso) {
        throw new Error(`آخر يوم عمل (${data.lastWorkingDay}) لا يمكن أن يكون تاريخاً سابقاً لتاريخ اليوم`);
      }

      const existingSep = emp.metadata?.separation;
      if (existingSep && !["finalized", "cancelled"].includes(existingSep.status)) {
        throw new Error("يوجد طلب استقالة أو إجراء إنهاء خدمة نشط بالفعل للموظف");
      }

      const { data: existingReq, error: checkErr } = await supabase
        .from("requests")
        .select("id")
        .eq("employee_id", emp.id)
        .eq("status", "pending")
        .ilike("reason", `${RESIGNATION_MARKER}%`)
        .limit(1);
      if (checkErr) throw new Error(`تعذر التحقق من الطلبات السابقة: ${checkErr.message}`);
      if (existingReq && existingReq.length > 0) {
        throw new Error("يوجد طلب استقالة أو إجراء إنهاء خدمة نشط بالفعل للموظف");
      }

      const noticeDays = Math.max(
        0,
        Math.round((Date.parse(data.lastWorkingDay) - Date.parse(todayIso)) / 86_400_000),
      );
      const { data: reqRow, error: reqErr } = await supabase
        .from("requests")
        .insert({
          employee_id: emp.id,
          type: "leave",
          status: "pending",
          start_date: todayIso,
          end_date: data.lastWorkingDay,
          days: noticeDays,
          reason: `${RESIGNATION_MARKER}${data.reason}`,
          reference: `RES-${todayIso.replace(/-/g, "")}-${emp.id.slice(0, 6)}`,
          created_by: context.userId,
          current_step_index: 0,
          total_steps: 1,
        })
        .select("id")
        .single();
      if (reqErr) throw new Error(`تعذر تقديم الاستقالة: ${reqErr.message}`);

      return {
        ok: true,
        separation_id: emp.id,
        request_id: reqRow.id,
        last_working_day: data.lastWorkingDay,
        status: "pending",
      };
    }
    return res;
  });

export const initiateSeparationServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: {
    employeeId: string;
    separationType: string;
    lastWorkingDay: string;
    reason: string;
    noticeServed?: boolean;
  }) => {
    if (!input?.employeeId) throw new Error("معرف الموظف مطلوب");
    if (!input?.lastWorkingDay) throw new Error("تاريخ انتهاء الخدمة مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...HR_ROLES]);

    const { data: res, error } = await supabase.rpc("initiate_separation_hr_atomic", {
      p_employee_id: data.employeeId,
      p_separation_type: data.separationType,
      p_last_working_day: data.lastWorkingDay,
      p_reason: data.reason,
      p_notice_served: data.noticeServed ?? true,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر بدء إنهاء الخدمة: ${error.message}`);
      }

      const { data: emp, error: empErr } = await supabase
        .from("employees")
        .select("id, company_id, metadata")
        .eq("id", data.employeeId)
        .maybeSingle();
      if (empErr) throw new Error(`تعذر قراءة بيانات الموظف: ${empErr.message}`);
      if (!emp) throw new Error("الموظف غير موجود (404)");

      const [{ data: assets, error: assetErr }, { data: activeLoans, error: loanErr }] = await Promise.all([
        supabase
          .from("hardware_assets")
          .select("id, name, name_ar, asset_tag, status")
          .eq("assigned_to_employee_id", emp.id)
          .neq("status", "available"),
        supabase
          .from("loans")
          .select("id, remaining_balance")
          .eq("employee_id", emp.id)
          .eq("status", "active"),
      ]);
      if (assetErr) throw new Error(`تعذر قراءة العهد المسلمة: ${assetErr.message}`);
      if (loanErr) throw new Error(`تعذر قراءة السلف النشطة: ${loanErr.message}`);

      const todayIso = new Date().toISOString().slice(0, 10);
      const nowIso = new Date().toISOString();
      const noticeDays = Math.max(
        0,
        Math.round((Date.parse(data.lastWorkingDay) - Date.parse(todayIso)) / 86_400_000),
      );
      const clearanceItems = buildFallbackClearanceItems(
        emp.id,
        emp.company_id || "",
        emp.id,
        assets ?? [],
        (activeLoans ?? []).filter((l: any) => Number(l.remaining_balance ?? 0) > 0),
      );

      const existingMeta =
        emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
          ? emp.metadata
          : {};
      const { error: updErr } = await supabase
        .from("employees")
        .update({
          exit_date: data.lastWorkingDay,
          metadata: {
            ...existingMeta,
            separation: {
              id: emp.id,
              separationType: data.separationType,
              initiatedBy: "hr",
              requestedDate: todayIso,
              lastWorkingDay: data.lastWorkingDay,
              reason: data.reason,
              noticePeriodDays: noticeDays,
              noticePeriodServed: data.noticeServed ?? true,
              workflowStatus: "approved",
              clearanceStatus: "in_progress",
              settlementStatus: "not_calculated",
              status: "in_clearance",
              createdAt: nowIso,
              clearanceItems,
            },
          },
          updated_at: nowIso,
        })
        .eq("id", emp.id);
      if (updErr) throw new Error(`تعذر بدء إنهاء الخدمة: ${updErr.message}`);

      return {
        ok: true,
        separation_id: emp.id,
        clearance_items_count: clearanceItems.length,
        status: "in_clearance",
      };
    }
    return res;
  });

export const updateClearanceItemServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: {
    itemId: string;
    status: "pending" | "cleared" | "waived" | "blocked";
    notes?: string;
    evidenceUrl?: string;
  }) => {
    if (!input?.itemId) throw new Error("معرف البند مطلوب");
    if (!input?.status) throw new Error("حالة البند مطلوبة");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    const { data: res, error } = await supabase.rpc("update_clearance_item_atomic", {
      p_item_id: data.itemId,
      p_status: data.status,
      p_notes: data.notes || null,
      p_evidence_url: data.evidenceUrl || null,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر تحديث بند إخلاء الطرف: ${error.message}`);
      }

      await assertRole(supabase, context.userId, [...CLEARANCE_ROLES]);
      if (!["pending", "cleared", "waived", "blocked"].includes(data.status)) {
        throw new Error(`حالة البند غير صالحة: ${data.status}`);
      }

      const empIdFromItem = data.itemId.includes("::") ? data.itemId.split("::")[0] : null;
      if (!empIdFromItem) throw new Error("بند إخلاء الطرف غير موجود");

      const { data: emp, error: empErr } = await supabase
        .from("employees")
        .select("id, metadata")
        .eq("id", empIdFromItem)
        .maybeSingle();
      if (empErr) throw new Error(`تعذر قراءة بيانات الموظف: ${empErr.message}`);
      if (!emp) throw new Error("بند إخلاء الطرف غير موجود");

      const existingMeta =
        emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
          ? emp.metadata
          : {};
      const sepMeta = existingMeta.separation;
      const items: any[] = Array.isArray(sepMeta?.clearanceItems) ? [...sepMeta.clearanceItems] : [];
      const idx = items.findIndex((i) => i.id === data.itemId);
      if (idx < 0) throw new Error("بند إخلاء الطرف غير موجود");

      const targetItem = items[idx];
      if (targetItem.category === "assets_return" && targetItem.assetId && data.status === "cleared") {
        const { error: assetUpdErr } = await supabase
          .from("hardware_assets")
          .update({
            status: "available",
            assigned_to_employee_id: null,
            assigned_to: null,
          })
          .eq("id", targetItem.assetId);
        if (assetUpdErr) throw new Error(`تعذر تحديث حالة الأصل: ${assetUpdErr.message}`);
      }

      const nowIso = new Date().toISOString();
      const isDone = data.status === "cleared" || data.status === "waived";
      items[idx] = {
        ...targetItem,
        status: data.status,
        notes: data.notes ?? targetItem.notes ?? null,
        evidenceUrl: data.evidenceUrl ?? targetItem.evidenceUrl ?? null,
        completedAt: isDone ? nowIso : null,
        completedBy: isDone ? context.userId : null,
      };

      const pendingCount = items.filter((i) => i.status === "pending").length;
      const blockedCount = items.filter((i) => i.status === "blocked").length;
      const nextClearanceStatus =
        blockedCount > 0 ? "blocked" : pendingCount === 0 ? "completed" : "in_progress";
      const nextSepStatus =
        blockedCount === 0 && pendingCount === 0 && sepMeta?.status === "in_clearance"
          ? "settlement_ready"
          : sepMeta?.status || "in_clearance";

      const { error: updErr } = await supabase
        .from("employees")
        .update({
          metadata: {
            ...existingMeta,
            separation: {
              ...sepMeta,
              clearanceStatus: nextClearanceStatus,
              status: nextSepStatus,
              clearanceItems: items,
            },
          },
          updated_at: nowIso,
        })
        .eq("id", emp.id);
      if (updErr) throw new Error(`تعذر تحديث بند إخلاء الطرف: ${updErr.message}`);

      return {
        ok: true,
        item_id: data.itemId,
        status: data.status,
        remaining_pending: pendingCount,
      };
    }
    return res;
  });

export const finalizeOffboardingServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { separationId: string }) => {
    if (!input?.separationId) throw new Error("معرف إجراء إنهاء الخدمة مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...HR_ROLES]);

    const { data: res, error } = await supabase.rpc("finalize_employee_offboarding_atomic", {
      p_separation_id: data.separationId,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر إنهاء الخدمة: ${error.message}`);
      }

      const { data: emp, error: empErr } = await supabase
        .from("employees")
        .select("id, status, exit_date, metadata")
        .eq("id", data.separationId)
        .maybeSingle();
      if (empErr) throw new Error(`تعذر قراءة بيانات الموظف: ${empErr.message}`);
      if (!emp) throw new Error("إجراء إنهاء الخدمة غير موجود (404)");

      const existingMeta =
        emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
          ? emp.metadata
          : {};
      const sepMeta = existingMeta.separation;
      if (emp.status === "terminated" && sepMeta?.status === "finalized") {
        throw new Error("تم إنهاء خدمة الموظف وإغلاق ملفه مسبقًا");
      }

      const items: any[] = Array.isArray(sepMeta?.clearanceItems) ? sepMeta.clearanceItems : [];
      const incompleteCount = items.filter(
        (i) => i.status !== "cleared" && i.status !== "waived",
      ).length;
      if (incompleteCount > 0) {
        throw new Error(`لا يمكن إنهاء الخدمة لوجود بنود إخلاء طرف غير مكتملة (${incompleteCount} بند)`);
      }

      const [{ count: unreturnedAssets, error: assetErr }, { data: settlement, error: settErr }] =
        await Promise.all([
          supabase
            .from("hardware_assets")
            .select("id", { count: "exact", head: true })
            .eq("assigned_to_employee_id", emp.id)
            .neq("status", "available"),
          supabase
            .from("settlements")
            .select("id, status")
            .eq("employee_id", emp.id)
            .in("status", ["approved", "paid"])
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);
      if (assetErr) throw new Error(`تعذر التحقق من العهد: ${assetErr.message}`);
      if (settErr) throw new Error(`تعذر التحقق من المخالصة: ${settErr.message}`);
      if ((unreturnedAssets ?? 0) > 0) {
        throw new Error(`لا يمكن إنهاء الخدمة لوجود عهد / أصول غير مستلمة (${unreturnedAssets} أصل)`);
      }
      if (!settlement?.id) {
        throw new Error("لا يمكن إنهاء الخدمة قبل اعتماد مخالصة نهاية الخدمة رسميًا");
      }

      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from("employees")
        .update({
          status: "terminated",
          exit_date: sepMeta?.lastWorkingDay || emp.exit_date || nowIso.slice(0, 10),
          metadata: {
            ...existingMeta,
            separation: {
              ...(sepMeta || { id: emp.id }),
              status: "finalized",
              clearanceStatus: "completed",
              settlementStatus: settlement.status === "paid" ? "paid" : "approved",
              settlementId: settlement.id,
              finalizedAt: nowIso,
            },
          },
          updated_at: nowIso,
        })
        .eq("id", emp.id);
      if (updErr) throw new Error(`تعذر إنهاء الخدمة: ${updErr.message}`);

      return {
        ok: true,
        separation_id: data.separationId,
        employee_id: emp.id,
        status: "finalized",
        employee_status: "terminated",
      };
    }
    return res;
  });
