import { supabase } from "@/integrations/supabase/client";
import type { ServiceRequest } from "../../types";
import type { WorkflowRequestFilters } from "./workflow-repository";
import { matchesAssignment } from "./request-scope";

export async function sessionRequests(user: string, scope: "mine" | "inbox" | "leave", filters: WorkflowRequestFilters = {}, year?: number) {
  if (!user) throw new Error("يلزم تسجيل الدخول");
  const own = await supabase.from("employees").select("id, company_id").eq("user_id", user);
  if (own.error) throw own.error;
  const companies = new Set(own.data.flatMap(e => e.company_id ? [e.company_id] : []));
  const page = Math.max(1, filters.page || 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize || 20));
  const empty = { data: [] as ServiceRequest[], totalCount: 0, page, pageSize };
  if (!own.data.length) return empty;
  const inbox = scope === "inbox";
  if (inbox && !companies.size) return empty;
  const steps = inbox ? await supabase.from("approval_steps")
    .select("request_id,step_order,status,approver_user_id")
    .eq("approver_user_id", user).eq("status", "pending") : { data: [], error: null };
  if (steps.error) throw steps.error;
  const assigned = steps.data ?? [];
  if (inbox && !assigned.length) return empty;
  const rows: ServiceRequest[] = [];
  const term = filters.search?.trim().toLowerCase();
  for (let offset = 0; ; offset += 200) {
    let query = supabase.from("requests")
      .select("id,reference,employee_id,type,status,start_date,end_date,days,amount,reason,decision_note,decided_at,created_at,current_step_index,total_steps,current_approver_role,employees!requests_employee_id_fkey!inner(user_id,company_id,full_name,department_id)")
      .order("created_at", { ascending: false }).order("id").range(offset, offset + 199);
    if (inbox) {
      query = query.eq("status", "pending").in("id", assigned.map(s => s.request_id))
        .in("employees.company_id", Array.from(companies));
    } else {
      query = query.eq("employees.user_id", user).in("employee_id", own.data.map(e => e.id));
    }
    if (scope === "leave") query = query.eq("type", "leave");
    const result = await query;
    if (result.error) throw result.error;
    for (const r of result.data) {
      const e = r.employees;
      if (!e || (!inbox && e.user_id !== user)) continue;
      if (inbox && !assigned.some(s => s.request_id === r.id &&
        matchesAssignment(s, user, r.current_step_index, e.company_id, companies, e.user_id))) continue;
      const date = (r.start_date || r.created_at).slice(0, 10);
      if (year && date.slice(0, 4) !== String(year)) continue;
      if (filters.departmentId && e.department_id !== filters.departmentId) continue;
      if ((filters.dateFrom && date < filters.dateFrom) || (filters.dateTo && date > filters.dateTo)) continue;
      const type = ({ leave: "leave", attendance_fix: "attendance_correction", advance: "loan_advance", expense: "expense_claim" } as const)[r.type];
      const status = r.status === "pending" ? "pending_approval" : r.status;
      if (filters.type && filters.type !== "all" && filters.type !== type) continue;
      if (filters.status && filters.status !== "all" && filters.status !== status) continue;
      if (term && ![r.reference, e.full_name, r.reason].some(v => v?.toLowerCase().includes(term))) continue;
      rows.push({
        id: r.id, referenceNo: r.reference, requesterId: r.employee_id, requesterName: e.full_name || "موظف",
        type, status, currentStepIndex: r.current_step_index, totalSteps: r.total_steps,
        currentApproverRole: r.current_approver_role || undefined, submittedAt: r.created_at,
        updatedAt: r.decided_at || r.created_at, timeline: [],
        payload: { reason: r.reason, amount: r.amount, startDate: r.start_date,
          endDate: r.end_date, totalDays: r.days, decisionNote: r.decision_note, decidedAt: r.decided_at },
      });
    }
    if (result.data.length < 200) break;
  }
  return { data: scope === "leave" ? rows : rows.slice((page - 1) * pageSize, page * pageSize), totalCount: rows.length, page, pageSize };
}
