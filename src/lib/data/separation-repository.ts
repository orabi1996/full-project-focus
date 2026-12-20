import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { queryKeys } from "../query/query-keys";
import { useAuth } from "../auth/AuthContext";

export interface EmployeeSeparation {
  id: string;
  companyId: string;
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  departmentName?: string;
  separationType: "resignation" | "contract_expiration" | "termination" | "retirement" | "other";
  initiatedBy: "employee" | "hr";
  requestId?: string | null;
  requestedDate: string;
  lastWorkingDay: string;
  reason: string;
  noticePeriodDays: number;
  noticePeriodServed: boolean;
  workflowStatus: "draft" | "pending" | "approved" | "rejected" | "withdrawn";
  clearanceStatus: "pending" | "in_progress" | "completed" | "blocked";
  settlementStatus: "not_calculated" | "calculated" | "approved" | "paid";
  settlementId?: string | null;
  status: "pending" | "in_clearance" | "settlement_ready" | "finalized" | "cancelled";
  finalizedAt?: string | null;
  createdAt: string;
}

export interface ClearanceItem {
  id: string;
  separationId: string;
  companyId: string;
  employeeId: string;
  category: "hr" | "manager_handover" | "assets_return" | "documents" | "finance" | "loans" | "it_access";
  itemKey: string;
  titleAr: string;
  assignedRole: string;
  status: "pending" | "cleared" | "waived" | "blocked";
  assetId?: string | null;
  loanId?: string | null;
  completedBy?: string | null;
  completedAt?: string | null;
  notes?: string | null;
  evidenceUrl?: string | null;
}

// ============================================================================
// GUARDED MISSING-RPC / MISSING-TABLE HELPER
// ============================================================================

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

const RESIGNATION_MARKER = "[RESIGNATION] ";

function buildStandardClearanceItems(
  separationId: string,
  companyId: string,
  employeeId: string,
  assets: any[],
  loans: any[],
): ClearanceItem[] {
  const items: ClearanceItem[] = [];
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
  const standardDefs: Array<{
    key: string;
    category: ClearanceItem["category"];
    titleAr: string;
    assignedRole: string;
  }> = [
    {
      key: "hr_interview",
      category: "hr",
      titleAr: "المقابلة الختامية وتسليم الهوية والوثائق",
      assignedRole: "hr_manager",
    },
    {
      key: "dept_handover",
      category: "manager_handover",
      titleAr: "تسليم المهام والمشاريع لمدير الإدارة",
      assignedRole: "dept_head",
    },
    {
      key: "it_revocation",
      category: "it_access",
      titleAr: "إيقاف البريد الإلكتروني وصلاحيات الأنظمة",
      assignedRole: "it_admin",
    },
    {
      key: "finance_clearance",
      category: "finance",
      titleAr: "إخلاء الطرف المالي وتسوية العهد والمصروفات",
      assignedRole: "finance_officer",
    },
  ];
  for (const def of standardDefs) {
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

// ============================================================================
// 1. SEPARATIONS LIST HOOK
// ============================================================================

export function useEmployeeSeparations(filters: { status?: string; employeeId?: string } = {}) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo);

  return useQuery({
    queryKey: queryKeys.separations.list(filters),
    queryFn: async (): Promise<EmployeeSeparation[]> => {
      if (!isLive) return [];

      let query = (supabase as any)
        .from("employee_separations")
        .select(`
          *,
          employees (
            id,
            employee_no,
            first_name_ar,
            last_name_ar,
            full_name
          )
        `)
        .order("created_at", { ascending: false });

      if (filters.status) query = query.eq("status", filters.status);
      if (filters.employeeId) query = query.eq("employee_id", filters.employeeId);

      const { data, error } = await query;
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        let empQuery = (supabase as any)
          .from("employees")
          .select("id, company_id, employee_no, first_name_ar, last_name_ar, full_name, status, exit_date, metadata, created_at, updated_at")
          .order("updated_at", { ascending: false });
        if (filters.employeeId) empQuery = empQuery.eq("id", filters.employeeId);

        let reqQuery = (supabase as any)
          .from("requests")
          .select("id, employee_id, start_date, end_date, days, reason, status, created_at, employees(id, company_id, employee_no, first_name_ar, last_name_ar, full_name)")
          .ilike("reason", `${RESIGNATION_MARKER}%`)
          .order("created_at", { ascending: false });
        if (filters.employeeId) reqQuery = reqQuery.eq("employee_id", filters.employeeId);

        const [{ data: empRows, error: empErr }, { data: reqRows, error: reqErr }] = await Promise.all([
          empQuery,
          reqQuery,
        ]);
        if (empErr) throw new Error(empErr.message);
        if (reqErr && !isMissingRpcOrTableError(reqErr)) throw new Error(reqErr.message);

        const separations: EmployeeSeparation[] = [];
        const coveredEmployees = new Set<string>();

        for (const emp of empRows || []) {
          const sepMeta = emp.metadata && typeof emp.metadata === "object" ? emp.metadata.separation : null;
          if (!sepMeta && emp.status !== "terminated" && !emp.exit_date) continue;

          coveredEmployees.add(emp.id);
          const empName = emp.first_name_ar
            ? `${emp.first_name_ar} ${emp.last_name_ar ?? ""}`.trim()
            : emp.full_name || "—";
          const derivedStatus: EmployeeSeparation["status"] =
            sepMeta?.status || (emp.status === "terminated" ? "finalized" : "in_clearance");
          separations.push({
            id: sepMeta?.id || emp.id,
            companyId: emp.company_id || "",
            employeeId: emp.id,
            employeeName: empName,
            employeeNo: emp.employee_no || "—",
            separationType: sepMeta?.separationType || "termination",
            initiatedBy: sepMeta?.initiatedBy || "hr",
            requestId: sepMeta?.requestId ?? null,
            requestedDate: sepMeta?.requestedDate || (emp.updated_at || emp.created_at || "").slice(0, 10),
            lastWorkingDay: sepMeta?.lastWorkingDay || emp.exit_date || "",
            reason: sepMeta?.reason || "",
            noticePeriodDays: Number(sepMeta?.noticePeriodDays ?? 0),
            noticePeriodServed: Boolean(sepMeta?.noticePeriodServed ?? true),
            workflowStatus: sepMeta?.workflowStatus || "approved",
            clearanceStatus: sepMeta?.clearanceStatus || (derivedStatus === "finalized" ? "completed" : "in_progress"),
            settlementStatus: sepMeta?.settlementStatus || "not_calculated",
            settlementId: sepMeta?.settlementId ?? null,
            status: derivedStatus,
            finalizedAt: sepMeta?.finalizedAt ?? (emp.status === "terminated" ? emp.updated_at : null),
            createdAt: sepMeta?.createdAt || emp.created_at,
          });
        }

        for (const req of reqRows || []) {
          if (coveredEmployees.has(req.employee_id)) continue;
          const emp = req.employees;
          const empName = emp?.first_name_ar
            ? `${emp.first_name_ar} ${emp.last_name_ar ?? ""}`.trim()
            : emp?.full_name || "—";
          const cleanReason = String(req.reason || "").replace(RESIGNATION_MARKER, "");
          const sepStatus: EmployeeSeparation["status"] =
            req.status === "approved"
              ? "in_clearance"
              : req.status === "rejected"
                ? "cancelled"
                : "pending";
          separations.push({
            id: req.employee_id,
            companyId: emp?.company_id || "",
            employeeId: req.employee_id,
            employeeName: empName,
            employeeNo: emp?.employee_no || "—",
            separationType: "resignation",
            initiatedBy: "employee",
            requestId: req.id,
            requestedDate: req.start_date || (req.created_at || "").slice(0, 10),
            lastWorkingDay: req.end_date || "",
            reason: cleanReason,
            noticePeriodDays: Number(req.days ?? 0),
            noticePeriodServed: true,
            workflowStatus: req.status || "pending",
            clearanceStatus: "pending",
            settlementStatus: "not_calculated",
            settlementId: null,
            status: sepStatus,
            finalizedAt: null,
            createdAt: req.created_at,
          });
        }

        return filters.status
          ? separations.filter((s) => s.status === filters.status)
          : separations;
      }

      return (data || []).map((s: any) => ({
        id: s.id,
        companyId: s.company_id,
        employeeId: s.employee_id,
        employeeName: s.employees
          ? (s.employees.first_name_ar ? `${s.employees.first_name_ar} ${s.employees.last_name_ar}` : s.employees.full_name)
          : "—",
        employeeNo: s.employees?.employee_no || "—",
        separationType: s.separation_type,
        initiatedBy: s.initiated_by,
        requestId: s.request_id,
        requestedDate: s.requested_date,
        lastWorkingDay: s.last_working_day,
        reason: s.reason,
        noticePeriodDays: s.notice_period_days || 0,
        noticePeriodServed: Boolean(s.notice_period_served),
        workflowStatus: s.workflow_status,
        clearanceStatus: s.clearance_status,
        settlementStatus: s.settlement_status,
        settlementId: s.settlement_id,
        status: s.status,
        finalizedAt: s.finalized_at,
        createdAt: s.created_at,
      }));
    },
    enabled: isLive,
    staleTime: 15_000,
  });
}

// ============================================================================
// 2. CLEARANCE ITEMS HOOK
// ============================================================================

export function useClearanceItems(separationId?: string | null) {
  const { session, isDemo } = useAuth();
  const isLive = Boolean(session && !isDemo && separationId);

  return useQuery({
    queryKey: queryKeys.separations.clearance(separationId || ""),
    queryFn: async (): Promise<ClearanceItem[]> => {
      if (!isLive || !separationId) return [];

      const { data, error } = await (supabase as any)
        .from("clearance_items")
        .select("*")
        .eq("separation_id", separationId)
        .order("category", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: emp, error: empErr } = await (supabase as any)
          .from("employees")
          .select("id, company_id, metadata")
          .eq("id", separationId)
          .maybeSingle();
        if (empErr) throw new Error(empErr.message);
        if (!emp) return [];

        const storedItems = emp.metadata?.separation?.clearanceItems;
        if (Array.isArray(storedItems)) {
          return storedItems as ClearanceItem[];
        }

        const [{ data: assets, error: assetErr }, { data: activeLoans, error: loanErr }] = await Promise.all([
          (supabase as any)
            .from("hardware_assets")
            .select("id, name, name_ar, asset_tag, status")
            .eq("assigned_to_employee_id", emp.id)
            .neq("status", "available"),
          (supabase as any)
            .from("loans")
            .select("id, remaining_balance")
            .eq("employee_id", emp.id)
            .eq("status", "active"),
        ]);
        if (assetErr) throw new Error(assetErr.message);
        if (loanErr) throw new Error(loanErr.message);

        return buildStandardClearanceItems(
          separationId,
          emp.company_id || "",
          emp.id,
          assets || [],
          (activeLoans || []).filter((l: any) => Number(l.remaining_balance ?? 0) > 0),
        );
      }

      return (data || []).map((c: any) => ({
        id: c.id,
        separationId: c.separation_id,
        companyId: c.company_id,
        employeeId: c.employee_id,
        category: c.category,
        itemKey: c.item_key,
        titleAr: c.title_ar,
        assignedRole: c.assigned_role,
        status: c.status,
        assetId: c.asset_id,
        loanId: c.loan_id,
        completedBy: c.completed_by,
        completedAt: c.completed_at,
        notes: c.notes,
        evidenceUrl: c.evidence_url,
      }));
    },
    enabled: isLive,
    staleTime: 10_000,
  });
}

// ============================================================================
// 3. SEPARATION & CLEARANCE MUTATIONS HOOK
// ============================================================================

export function useSeparationMutations() {
  const queryClient = useQueryClient();

  const submitResignation = useMutation({
    mutationFn: async (params: { lastWorkingDay: string; reason: string; noticeServed?: boolean }) => {
      const { data, error } = await (supabase as any).rpc("submit_resignation_atomic", {
        p_last_working_day: params.lastWorkingDay,
        p_reason: params.reason,
        p_notice_served: params.noticeServed ?? true,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: userRes, error: authErr } = await supabase.auth.getUser();
        if (authErr || !userRes?.user?.id) {
          throw new Error("المستخدم ليس له ملف موظف نشط لتقديم الاستقالة");
        }
        const { data: emp, error: empErr } = await (supabase as any)
          .from("employees")
          .select("id, status, metadata")
          .eq("user_id", userRes.user.id)
          .maybeSingle();
        if (empErr) throw new Error(empErr.message);
        if (!emp) throw new Error("المستخدم ليس له ملف موظف نشط لتقديم الاستقالة");
        if (emp.status !== "active") {
          throw new Error(`الموظف ليس على رأس العمل لتقديم الاستقالة (الحالة الحالية: ${emp.status})`);
        }

        const todayIso = new Date().toISOString().slice(0, 10);
        if (params.lastWorkingDay < todayIso) {
          throw new Error(`آخر يوم عمل (${params.lastWorkingDay}) لا يمكن أن يكون تاريخاً سابقاً لتاريخ اليوم`);
        }

        const existingSep = emp.metadata?.separation;
        if (existingSep && !["finalized", "cancelled"].includes(existingSep.status)) {
          throw new Error("يوجد طلب استقالة أو إجراء إنهاء خدمة نشط بالفعل للموظف");
        }

        const { data: existingResReq, error: checkReqErr } = await (supabase as any)
          .from("requests")
          .select("id")
          .eq("employee_id", emp.id)
          .eq("status", "pending")
          .ilike("reason", `${RESIGNATION_MARKER}%`)
          .limit(1);
        if (checkReqErr) throw new Error(checkReqErr.message);
        if (existingResReq && existingResReq.length > 0) {
          throw new Error("يوجد طلب استقالة أو إجراء إنهاء خدمة نشط بالفعل للموظف");
        }

        const noticeDays = Math.max(
          0,
          Math.round((Date.parse(params.lastWorkingDay) - Date.parse(todayIso)) / 86_400_000),
        );
        const { data: reqRow, error: reqErr } = await (supabase as any)
          .from("requests")
          .insert({
            employee_id: emp.id,
            type: "leave",
            status: "pending",
            start_date: todayIso,
            end_date: params.lastWorkingDay,
            days: noticeDays,
            reason: `${RESIGNATION_MARKER}${params.reason}`,
            reference: `RES-${todayIso.replace(/-/g, "")}-${emp.id.slice(0, 6)}`,
            created_by: userRes.user.id,
            current_step_index: 0,
            total_steps: 1,
          })
          .select("id")
          .single();
        if (reqErr) throw new Error(reqErr.message);

        return {
          ok: true,
          separation_id: emp.id,
          request_id: reqRow.id,
          last_working_day: params.lastWorkingDay,
          status: "pending",
        };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم إرسال إشعار الاستقالة بنجاح لمسار الاعتماد الإداري");
      void queryClient.invalidateQueries({ queryKey: queryKeys.separations.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تقديم طلب الاستقالة");
    },
  });

  const initiateSeparation = useMutation({
    mutationFn: async (params: {
      employeeId: string;
      separationType: string;
      lastWorkingDay: string;
      reason: string;
      noticeServed?: boolean;
    }) => {
      const { data, error } = await (supabase as any).rpc("initiate_separation_hr_atomic", {
        p_employee_id: params.employeeId,
        p_separation_type: params.separationType,
        p_last_working_day: params.lastWorkingDay,
        p_reason: params.reason,
        p_notice_served: params.noticeServed ?? true,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: emp, error: empErr } = await (supabase as any)
          .from("employees")
          .select("id, company_id, metadata")
          .eq("id", params.employeeId)
          .maybeSingle();
        if (empErr) throw new Error(empErr.message);
        if (!emp) throw new Error("الموظف غير موجود (404)");

        const [{ data: assets, error: assetErr }, { data: activeLoans, error: loanErr }] = await Promise.all([
          (supabase as any)
            .from("hardware_assets")
            .select("id, name, name_ar, asset_tag, status")
            .eq("assigned_to_employee_id", emp.id)
            .neq("status", "available"),
          (supabase as any)
            .from("loans")
            .select("id, remaining_balance")
            .eq("employee_id", emp.id)
            .eq("status", "active"),
        ]);
        if (assetErr) throw new Error(assetErr.message);
        if (loanErr) throw new Error(loanErr.message);

        const todayIso = new Date().toISOString().slice(0, 10);
        const nowIso = new Date().toISOString();
        const noticeDays = Math.max(
          0,
          Math.round((Date.parse(params.lastWorkingDay) - Date.parse(todayIso)) / 86_400_000),
        );
        const clearanceItems = buildStandardClearanceItems(
          emp.id,
          emp.company_id || "",
          emp.id,
          assets || [],
          (activeLoans || []).filter((l: any) => Number(l.remaining_balance ?? 0) > 0),
        );

        const existingMeta =
          emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
            ? emp.metadata
            : {};
        const separationMeta = {
          id: emp.id,
          separationType: params.separationType,
          initiatedBy: "hr",
          requestedDate: todayIso,
          lastWorkingDay: params.lastWorkingDay,
          reason: params.reason,
          noticePeriodDays: noticeDays,
          noticePeriodServed: params.noticeServed ?? true,
          workflowStatus: "approved",
          clearanceStatus: "in_progress",
          settlementStatus: "not_calculated",
          status: "in_clearance",
          createdAt: nowIso,
          clearanceItems,
        };

        const { error: updErr } = await (supabase as any)
          .from("employees")
          .update({
            exit_date: params.lastWorkingDay,
            metadata: { ...existingMeta, separation: separationMeta },
            updated_at: nowIso,
          })
          .eq("id", emp.id);
        if (updErr) throw new Error(updErr.message);

        return {
          ok: true,
          separation_id: emp.id,
          clearance_items_count: clearanceItems.length,
          status: "in_clearance",
        };
      }
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `تم بدء إجراءات إنهاء الخدمة بنجاح وتوليد قائمة إخلاء الطرف (${data.clearance_items_count} بند)`
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.separations.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر بدء إجراءات إنهاء الخدمة");
    },
  });

  const updateClearanceItem = useMutation({
    mutationFn: async (params: {
      itemId: string;
      status: "pending" | "cleared" | "waived" | "blocked";
      notes?: string;
      evidenceUrl?: string;
    }) => {
      const { data, error } = await (supabase as any).rpc("update_clearance_item_atomic", {
        p_item_id: params.itemId,
        p_status: params.status,
        p_notes: params.notes || null,
        p_evidence_url: params.evidenceUrl || null,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        if (!["pending", "cleared", "waived", "blocked"].includes(params.status)) {
          throw new Error(`حالة البند غير صالحة: ${params.status}`);
        }

        const empIdFromItem = params.itemId.includes("::") ? params.itemId.split("::")[0] : null;
        if (!empIdFromItem) {
          throw new Error("بند إخلاء الطرف غير موجود");
        }

        const { data: emp, error: empErr } = await (supabase as any)
          .from("employees")
          .select("id, company_id, metadata")
          .eq("id", empIdFromItem)
          .maybeSingle();
        if (empErr) throw new Error(empErr.message);
        if (!emp) throw new Error("بند إخلاء الطرف غير موجود");

        const existingMeta =
          emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
            ? emp.metadata
            : {};
        const sepMeta = existingMeta.separation;
        const items: ClearanceItem[] = Array.isArray(sepMeta?.clearanceItems)
          ? [...sepMeta.clearanceItems]
          : [];
        const targetIndex = items.findIndex((i) => i.id === params.itemId);
        if (targetIndex < 0) throw new Error("بند إخلاء الطرف غير موجود");

        const targetItem = items[targetIndex];
        if (
          targetItem.category === "assets_return" &&
          targetItem.assetId &&
          params.status === "cleared"
        ) {
          const { error: assetUpdErr } = await (supabase as any)
            .from("hardware_assets")
            .update({
              status: "available",
              assigned_to_employee_id: null,
              assigned_to: null,
            })
            .eq("id", targetItem.assetId);
          if (assetUpdErr) throw new Error(assetUpdErr.message);
        }

        const { data: userRes } = await supabase.auth.getUser();
        const nowIso = new Date().toISOString();
        const isDone = params.status === "cleared" || params.status === "waived";
        items[targetIndex] = {
          ...targetItem,
          status: params.status,
          notes: params.notes ?? targetItem.notes ?? null,
          evidenceUrl: params.evidenceUrl ?? targetItem.evidenceUrl ?? null,
          completedAt: isDone ? nowIso : null,
          completedBy: isDone ? userRes?.user?.id ?? null : null,
        };

        const pendingCount = items.filter((i) => i.status === "pending").length;
        const blockedCount = items.filter((i) => i.status === "blocked").length;
        const nextClearanceStatus =
          blockedCount > 0 ? "blocked" : pendingCount === 0 ? "completed" : "in_progress";
        const nextSepStatus =
          blockedCount === 0 && pendingCount === 0 && sepMeta?.status === "in_clearance"
            ? "settlement_ready"
            : sepMeta?.status || "in_clearance";

        const { error: updErr } = await (supabase as any)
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
        if (updErr) throw new Error(updErr.message);

        return {
          ok: true,
          item_id: params.itemId,
          status: params.status,
          remaining_pending: pendingCount,
        };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم تحديث بند إخلاء الطرف بنجاح");
      void queryClient.invalidateQueries({ queryKey: queryKeys.separations.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "تعذر تحديث بند إخلاء الطرف");
    },
  });

  const finalizeOffboarding = useMutation({
    mutationFn: async (params: { separationId: string }) => {
      const { data, error } = await (supabase as any).rpc("finalize_employee_offboarding_atomic", {
        p_separation_id: params.separationId,
      });
      if (error) {
        if (!isMissingRpcOrTableError(error)) throw new Error(error.message);

        const { data: emp, error: empErr } = await (supabase as any)
          .from("employees")
          .select("id, status, exit_date, metadata")
          .eq("id", params.separationId)
          .maybeSingle();
        if (empErr) throw new Error(empErr.message);
        if (!emp) throw new Error("إجراء إنهاء الخدمة غير موجود (404)");

        const existingMeta =
          emp.metadata && typeof emp.metadata === "object" && !Array.isArray(emp.metadata)
            ? emp.metadata
            : {};
        const sepMeta = existingMeta.separation;
        if (emp.status === "terminated" && sepMeta?.status === "finalized") {
          throw new Error("تم إنهاء خدمة الموظف وإغلاق ملفه مسبقًا");
        }

        const clearanceItems: ClearanceItem[] = Array.isArray(sepMeta?.clearanceItems)
          ? sepMeta.clearanceItems
          : [];
        const incompleteItems = clearanceItems.filter(
          (i) => i.status !== "cleared" && i.status !== "waived",
        );
        if (incompleteItems.length > 0) {
          throw new Error(
            `لا يمكن إنهاء الخدمة لوجود بنود إخلاء طرف غير مكتملة (${incompleteItems.length} بند)`,
          );
        }

        const [{ count: unreturnedAssets, error: assetErr }, { data: settlement, error: settErr }] =
          await Promise.all([
            (supabase as any)
              .from("hardware_assets")
              .select("id", { count: "exact", head: true })
              .eq("assigned_to_employee_id", emp.id)
              .neq("status", "available"),
            (supabase as any)
              .from("settlements")
              .select("id, status")
              .eq("employee_id", emp.id)
              .in("status", ["approved", "paid"])
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);
        if (assetErr) throw new Error(assetErr.message);
        if (settErr) throw new Error(settErr.message);
        if ((unreturnedAssets ?? 0) > 0) {
          throw new Error(
            `لا يمكن إنهاء الخدمة لوجود عهد / أصول غير مستلمة (${unreturnedAssets} أصل)`,
          );
        }
        if (!settlement?.id) {
          throw new Error("لا يمكن إنهاء الخدمة قبل اعتماد مخالصة نهاية الخدمة رسميًا");
        }

        const nowIso = new Date().toISOString();
        const { error: updErr } = await (supabase as any)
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
        if (updErr) throw new Error(updErr.message);

        return {
          ok: true,
          separation_id: params.separationId,
          employee_id: emp.id,
          status: "finalized",
          employee_status: "terminated",
        };
      }
      return data;
    },
    onSuccess: () => {
      toast.success("تم إنهاء خدمة الموظف وإغلاق ملفه الوظيفي رسميًا بنجاح");
      void queryClient.invalidateQueries({ queryKey: queryKeys.separations.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.employees.all });
    },
    onError: (err: any) => {
      toast.error(err.message || "فشل إغلاق ملف الموظف وإنهاء خدمته");
    },
  });

  return {
    submitResignation: submitResignation.mutateAsync,
    isSubmittingResignation: submitResignation.isPending,
    initiateSeparation: initiateSeparation.mutateAsync,
    isInitiatingSeparation: initiateSeparation.isPending,
    updateClearanceItem: updateClearanceItem.mutateAsync,
    isUpdatingClearance: updateClearanceItem.isPending,
    finalizeOffboarding: finalizeOffboarding.mutateAsync,
    isFinalizingOffboarding: finalizeOffboarding.isPending,
  };
}
