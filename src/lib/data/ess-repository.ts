import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../../integrations/supabase/client";
import { useAuth } from "../auth/AuthContext";
import { useBootstrapData } from "../domains/bootstrap/use-bootstrap";
import { essQueryKeys } from "../query/ess-query-keys";
import type {
  EmployeeSelfProfile,
  AuthenticatedEmployeeContext,
  ProfileChangeRequest,
  ManagerTeamSummary,
  ManagerTeamMember,
} from "../domains/ess";
import { PROFILE_CHANGE_FIELDS_CATALOG } from "../domains/ess";

const db = supabase as any;

export interface EssRequestOptions {
  isDemo?: boolean;
  role?: string;
}

function isExplicitDemoMode(isDemo?: boolean): boolean {
  if (typeof import.meta !== "undefined" && import.meta.env?.PROD) {
    return false;
  }
  return Boolean(isDemo);
}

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

async function resolveFallbackAuthEmployee(companyId?: string): Promise<{
  userId: string | null;
  employee: Record<string, any> | null;
}> {
  const authApi = db?.auth;
  if (!authApi?.getUser) {
    return { userId: null, employee: null };
  }
  const { data: authData, error: authErr } = await authApi.getUser();
  if (authErr || !authData?.user?.id) {
    return { userId: null, employee: null };
  }
  const userId = authData.user.id as string;
  let query = db.from("employees").select("*").eq("user_id", userId);
  if (companyId) {
    query = query.eq("company_id", companyId);
  }
  const { data: empRow, error: empErr } = await query.limit(1).maybeSingle();
  if (empErr) {
    throw empErr instanceof Error ? empErr : new Error(empErr.message || "تعذر تحميل بيانات الموظف.");
  }
  return { userId, employee: empRow ?? null };
}

// ============================================================================
// DEMO FALLBACK FIXTURES
// ============================================================================
const DEMO_EMPLOYEE_SELF: EmployeeSelfProfile = {
  id: "emp-05",
  company_id: "demo-company",
  employee_no: "EMP-005",
  first_name_ar: "عبدالله",
  last_name_ar: "العتيبي",
  first_name_en: "Abdullah",
  last_name_en: "Al-Otaibi",
  full_name: "عبدالله العتيبي",
  email: "a.otaibi@madarx.sa",
  phone: "0551234567",
  job_title_ar: "مهندس برمجيات أول",
  job_title_en: "Senior Software Engineer",
  department_id: "dept-tech",
  department_name: "تقنية المعلومات",
  manager_id: "emp-01",
  manager_name: "سارة المنصور",
  status: "active",
  hire_date: "2023-01-15",
  contract_type: "full_time",
  national_id_or_iqama: "1089234567",
  nationality: "سعودي",
  gender: "male",
  marital_status: "married",
  avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
  basic_salary: 18500,
  housing_allowance: 4625,
  transport_allowance: 1200,
  total_salary: 24325,
  bank_iban: "SA0380000000608010167519",
  bank_name: "مصرف الراجحي",
  emergency_contact: {
    name: "فهد العتيبي",
    relation: "أب",
    phone: "0509876543",
  },
};

const DEMO_MANAGER_SELF: EmployeeSelfProfile = {
  id: "emp-01",
  company_id: "demo-company",
  employee_no: "EMP-001",
  first_name_ar: "سارة",
  last_name_ar: "المنصور",
  first_name_en: "Sarah",
  last_name_en: "Al-Mansour",
  full_name: "سارة المنصور",
  email: "s.mansour@madarx.sa",
  phone: "0501112233",
  job_title_ar: "مدير هندسة البرمجيات",
  job_title_en: "Software Engineering Director",
  department_id: "dept-tech",
  department_name: "تقنية المعلومات",
  manager_id: "emp-04",
  manager_name: "فيصل الشمري",
  status: "active",
  hire_date: "2021-06-01",
  contract_type: "full_time",
  national_id_or_iqama: "1071239874",
  nationality: "سعودي",
  gender: "female",
  marital_status: "married",
  avatar_url: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150",
  basic_salary: 32000,
  housing_allowance: 8000,
  transport_allowance: 2000,
  total_salary: 42000,
  bank_iban: "SA5510000001234567890123",
  bank_name: "البنك الأهلي السعودي (SNB)",
  emergency_contact: {
    name: "أحمد المنصور",
    relation: "زوج",
    phone: "0505556677",
  },
};

let localDemoRequests: ProfileChangeRequest[] = [
  {
    id: "pcr-demo-01",
    company_id: "demo-company",
    employee_id: "emp-05",
    request_number: "PCR-2026-0001",
    field_name: "bank_iban",
    field_label_ar: "رقم الحساب البنكي (IBAN)",
    field_label_en: "Bank IBAN",
    old_value: "SA0380000000608010167519",
    requested_value: "SA5510000001234567890123",
    reason: "تغيير الحساب الشخصي لمصرف الراجحي فرع الشركات",
    status: "pending",
    created_at: new Date(Date.now() - 3600 * 24 * 1000).toISOString(),
    updated_at: new Date(Date.now() - 3600 * 24 * 1000).toISOString(),
  },
];

const DEMO_TEAM_MEMBERS: ManagerTeamMember[] = [
  {
    id: "emp-05",
    employee_no: "EMP-005",
    full_name: "عبدالله العتيبي",
    first_name_ar: "عبدالله",
    last_name_ar: "العتيبي",
    email: "a.otaibi@madarx.sa",
    phone: "0551234567",
    job_title_ar: "مهندس برمجيات أول",
    department_name: "تقنية المعلومات",
    status: "active",
    avatar_url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
    hire_date: "2023-01-15",
    attendance_today: { status: "present", check_in: "08:15" },
    on_leave: false,
  },
  {
    id: "emp-06",
    employee_no: "EMP-006",
    full_name: "محمد القحطاني",
    first_name_ar: "محمد",
    last_name_ar: "القحطاني",
    email: "m.qahtani@madarx.sa",
    phone: "0543219876",
    job_title_ar: "مهندس واجهات أمامية",
    department_name: "تقنية المعلومات",
    status: "active",
    avatar_url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150",
    hire_date: "2023-04-10",
    attendance_today: { status: "present", check_in: "08:28" },
    on_leave: false,
  },
  {
    id: "emp-07",
    employee_no: "EMP-007",
    full_name: "ريم الغامدي",
    first_name_ar: "ريم",
    last_name_ar: "الغامدي",
    email: "r.ghamdi@madarx.sa",
    phone: "0567891234",
    job_title_ar: "مصممة تجربة المستخدم (UI/UX)",
    department_name: "تقنية المعلومات",
    status: "on_leave",
    avatar_url: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
    hire_date: "2023-08-01",
    attendance_today: null,
    on_leave: true,
  },
  {
    id: "emp-08",
    employee_no: "EMP-008",
    full_name: "خالد الحربي",
    first_name_ar: "خالد",
    last_name_ar: "الحربي",
    email: "k.harbi@madarx.sa",
    phone: "0598765432",
    job_title_ar: "مهندس DevOps وسحابيات",
    department_name: "تقنية المعلومات",
    status: "active",
    avatar_url: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150",
    hire_date: "2024-02-15",
    attendance_today: null,
    on_leave: false,
  },
];

// ============================================================================
// SERVER FETCHERS
// ============================================================================
export async function fetchAuthenticatedEmployeeContextServer(
  companyId?: string,
  options?: EssRequestOptions,
): Promise<AuthenticatedEmployeeContext> {
  if (isExplicitDemoMode(options?.isDemo)) {
    const isDemoManager =
      options?.role === "line_manager" ||
      options?.role === "hr_manager" ||
      options?.role === "super_admin";
    return {
      found: true,
      employee: isDemoManager ? DEMO_MANAGER_SELF : DEMO_EMPLOYEE_SELF,
      is_manager: isDemoManager,
      direct_reports_count: isDemoManager ? DEMO_TEAM_MEMBERS.length : 0,
    };
  }

  const { data, error } = await db.rpc("get_authenticated_employee_context", {
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw error instanceof Error
        ? error
        : new Error(error.message || "تعذر تحميل ملف الخدمة الذاتية من الخادم.");
    }

    const { employee: emp } = await resolveFallbackAuthEmployee(companyId);
    if (!emp?.id) {
      return {
        found: false,
        employee: null,
        is_manager: false,
        direct_reports_count: 0,
      };
    }

    const [deptRes, mgrRes, reportsRes] = await Promise.all([
      emp.department_id
        ? db.from("departments").select("name").eq("id", emp.department_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      emp.manager_id
        ? db
            .from("employees")
            .select("full_name, first_name_ar, last_name_ar")
            .eq("id", emp.manager_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      db
        .from("employees")
        .select("id", { count: "exact", head: true })
        .eq("manager_id", emp.id)
        .neq("status", "terminated"),
    ]);

    const deptName = (deptRes.data?.name as string) || "";
    const mgrData = mgrRes.data;
    const managerName =
      mgrData?.full_name ||
      `${mgrData?.first_name_ar ?? ""} ${mgrData?.last_name_ar ?? ""}`.trim() ||
      "";
    const directReportsCount = Number(reportsRes.count ?? 0);
    const meta = (
      emp.metadata && typeof emp.metadata === "object" ? emp.metadata : {}
    ) as Record<string, any>;
    const fullName =
      emp.full_name || `${emp.first_name_ar ?? ""} ${emp.last_name_ar ?? ""}`.trim() || "";
    const nameParts = fullName.split(/\s+/).filter(Boolean);
    const firstNameAr = emp.first_name_ar || nameParts[0] || "";
    const lastNameAr = emp.last_name_ar || nameParts.slice(1).join(" ") || "";

    const fallbackProfile: EmployeeSelfProfile = {
      id: emp.id,
      company_id: emp.company_id || companyId || "",
      employee_no: emp.employee_no || "",
      first_name_ar: firstNameAr,
      last_name_ar: lastNameAr,
      first_name_en: emp.first_name_en || "",
      last_name_en: emp.last_name_en || "",
      full_name: fullName,
      email: emp.email || emp.work_email || emp.personal_email || "",
      phone: emp.phone || "",
      job_title_ar: emp.job_title || emp.position_title || "",
      job_title_en: emp.job_title_en || emp.job_title || "",
      department_id: emp.department_id || "",
      department_name: deptName,
      manager_id: emp.manager_id || null,
      manager_name: managerName,
      status: emp.status || "active",
      hire_date: emp.hire_date || "",
      contract_type: emp.contract_type || "full_time",
      national_id_or_iqama: emp.national_id_or_iqama || "",
      nationality: emp.nationality || "",
      gender: emp.gender || "",
      marital_status: emp.marital_status || "",
      avatar_url: emp.avatar_url || meta.avatar_url || undefined,
      basic_salary: Number(emp.basic_salary ?? 0),
      housing_allowance: Number(emp.housing_allowance ?? meta.housing_allowance ?? 0),
      transport_allowance: Number(emp.transport_allowance ?? meta.transport_allowance ?? 0),
      total_salary: Number(emp.total_salary ?? emp.basic_salary ?? 0),
      bank_iban: emp.iban || emp.bank_iban || undefined,
      bank_name: emp.bank_name || undefined,
      emergency_contact: emp.emergency_contact || meta.emergency_contact || null,
    };

    return {
      found: true,
      employee: fallbackProfile,
      is_manager: directReportsCount > 0,
      direct_reports_count: directReportsCount,
    };
  }

  if (!data || typeof data.found !== "boolean" || (data.found && !data.employee?.id)) {
    return {
      found: false,
      employee: null,
      is_manager: false,
      direct_reports_count: 0,
    };
  }

  return {
    found: data.found,
    employee: data.found ? (data.employee as EmployeeSelfProfile) : null,
    is_manager: data.found && Boolean(data.is_manager),
    direct_reports_count: data.found ? Number(data.direct_reports_count || 0) : 0,
  };
}

export async function fetchMyProfileChangeRequestsServer(
  companyId?: string,
  options?: EssRequestOptions,
): Promise<ProfileChangeRequest[]> {
  if (isExplicitDemoMode(options?.isDemo)) {
    return [...localDemoRequests];
  }

  let query = db
    .from("employee_profile_change_requests")
    .select("*")
    .order("created_at", { ascending: false });

  if (companyId) {
    query = query.eq("company_id", companyId);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingRpcOrTableError(error)) {
      return [];
    }
    throw new Error(error.message || "تعذر تحميل طلبات تعديل البيانات.");
  }

  return (data ?? []).map((r: any) => ({
    id: r.id,
    company_id: r.company_id,
    employee_id: r.employee_id,
    request_number: r.request_number,
    field_name: r.field_name,
    field_label_ar: r.field_label_ar,
    field_label_en: r.field_label_en,
    old_value: r.old_value,
    requested_value: r.requested_value,
    reason: r.reason,
    attachment_file_id: r.attachment_file_id,
    attachment_name: r.attachment_name,
    status: r.status,
    reviewed_by: r.reviewed_by,
    reviewed_at: r.reviewed_at,
    review_notes: r.review_notes,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }));
}

export async function fetchManagerTeamSummaryServer(
  companyId?: string,
  options?: EssRequestOptions,
): Promise<ManagerTeamSummary> {
  if (isExplicitDemoMode(options?.isDemo)) {
    return {
      is_manager: true,
      total_team_members: DEMO_TEAM_MEMBERS.length,
      present_today: DEMO_TEAM_MEMBERS.filter((m) => m.attendance_today?.status === "present").length,
      on_leave_today: DEMO_TEAM_MEMBERS.filter((m) => m.on_leave).length,
      absent_today: 1,
      pending_leaves_count: 2,
      pending_profile_changes_count: 1,
    };
  }

  const { data, error } = await db.rpc("get_manager_team_summary", {
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message || "تعذر تحميل ملخص الفريق من الخادم.");
    }

    const { employee: myEmp } = await resolveFallbackAuthEmployee(companyId);
    if (!myEmp?.id) {
      return {
        is_manager: false,
        total_team_members: 0,
        present_today: 0,
        on_leave_today: 0,
        absent_today: 0,
        pending_leaves_count: 0,
        pending_profile_changes_count: 0,
      };
    }

    const { data: teamRows, error: teamErr } = await db
      .from("employees")
      .select("id, status")
      .eq("manager_id", myEmp.id)
      .neq("status", "terminated");
    if (teamErr) {
      throw new Error(teamErr.message || "تعذر تحميل بيانات الفريق.");
    }

    const members = (teamRows ?? []) as Array<{ id: string; status: string }>;
    if (members.length === 0) {
      return {
        is_manager: false,
        total_team_members: 0,
        present_today: 0,
        on_leave_today: 0,
        absent_today: 0,
        pending_leaves_count: 0,
        pending_profile_changes_count: 0,
      };
    }

    const memberIds = members.map((m) => m.id);
    const today = new Date().toISOString().slice(0, 10);

    const [attRes, leavesRes, pcrRes] = await Promise.all([
      db
        .from("attendance_records")
        .select("employee_id, status")
        .in("employee_id", memberIds)
        .eq("work_date", today),
      db
        .from("requests")
        .select("id", { count: "exact", head: true })
        .in("employee_id", memberIds)
        .eq("type", "leave")
        .eq("status", "pending"),
      db
        .from("employee_profile_change_requests")
        .select("id", { count: "exact", head: true })
        .in("employee_id", memberIds)
        .eq("status", "pending"),
    ]);

    if (attRes.error && !isMissingRpcOrTableError(attRes.error)) {
      throw new Error(attRes.error.message || "تعذر تحميل سجلات حضور الفريق.");
    }
    if (leavesRes.error && !isMissingRpcOrTableError(leavesRes.error)) {
      throw new Error(leavesRes.error.message || "تعذر تحميل طلبات إجازات الفريق.");
    }
    if (pcrRes.error && !isMissingRpcOrTableError(pcrRes.error)) {
      throw new Error(pcrRes.error.message || "تعذر تحميل طلبات تعديل بيانات الفريق.");
    }

    const attRows = (attRes.error ? [] : attRes.data ?? []) as Array<{
      employee_id: string;
      status: string;
    }>;
    const attByEmp = new Map(attRows.map((a) => [a.employee_id, a.status]));

    let presentToday = 0;
    let onLeaveToday = 0;
    let absentToday = 0;
    for (const m of members) {
      const attStatus = attByEmp.get(m.id);
      if (m.status === "on_leave" || attStatus === "leave") {
        onLeaveToday += 1;
      } else if (attStatus === "present" || attStatus === "late" || attStatus === "remote") {
        presentToday += 1;
      } else if (attStatus === "absent") {
        absentToday += 1;
      }
    }

    const pendingLeavesCount = leavesRes.error ? 0 : Number(leavesRes.count ?? 0);
    const pendingPcrCount = pcrRes.error ? 0 : Number(pcrRes.count ?? 0);

    return {
      is_manager: true,
      total_team_members: members.length,
      present_today: presentToday,
      on_leave_today: onLeaveToday,
      absent_today: absentToday,
      pending_leaves_count: pendingLeavesCount,
      pending_profile_changes_count: pendingPcrCount,
    };
  }

  if (!data) {
    return {
      is_manager: false,
      total_team_members: 0,
      present_today: 0,
      on_leave_today: 0,
      absent_today: 0,
      pending_leaves_count: 0,
      pending_profile_changes_count: 0,
    };
  }

  return {
    is_manager: Boolean(data.is_manager),
    total_team_members: Number(data.total_team_members || 0),
    present_today: Number(data.present_today || 0),
    on_leave_today: Number(data.on_leave_today || 0),
    absent_today: Number(data.absent_today || 0),
    pending_leaves_count: Number(data.pending_leaves_count || 0),
    pending_profile_changes_count: Number(data.pending_profile_changes_count || 0),
  };
}

export async function fetchManagerTeamMembersServer(
  companyId?: string,
  options?: EssRequestOptions,
): Promise<ManagerTeamMember[]> {
  if (isExplicitDemoMode(options?.isDemo)) {
    return [...DEMO_TEAM_MEMBERS];
  }

  const { data, error } = await db.rpc("get_manager_team_members", {
    p_company_id: companyId || null,
  });

  if (error) {
    if (!isMissingRpcOrTableError(error)) {
      throw new Error(error.message || "تعذر تحميل قائمة أعضاء الفريق من الخادم.");
    }

    const { employee: myEmp } = await resolveFallbackAuthEmployee(companyId);
    if (!myEmp?.id) {
      return [];
    }

    const { data: teamRows, error: teamErr } = await db
      .from("employees")
      .select("*")
      .eq("manager_id", myEmp.id)
      .neq("status", "terminated")
      .order("full_name");
    if (teamErr) {
      throw new Error(teamErr.message || "تعذر تحميل قائمة أعضاء الفريق.");
    }

    const members = (teamRows ?? []) as Record<string, any>[];
    if (members.length === 0) return [];

    const memberIds = members.map((m) => m.id);
    const deptIds = Array.from(
      new Set(members.map((m) => m.department_id).filter(Boolean) as string[]),
    );
    const today = new Date().toISOString().slice(0, 10);

    const [deptRes, attRes] = await Promise.all([
      deptIds.length > 0
        ? db.from("departments").select("id, name").in("id", deptIds)
        : Promise.resolve({ data: [], error: null }),
      db
        .from("attendance_records")
        .select("employee_id, status, check_in, check_out")
        .in("employee_id", memberIds)
        .eq("work_date", today),
    ]);

    const deptMap = new Map<string, string>(
      ((deptRes.data ?? []) as Array<{ id: string; name: string }>).map((d) => [d.id, d.name]),
    );
    const attMap = new Map<string, Record<string, any>>(
      ((attRes.error ? [] : attRes.data ?? []) as Record<string, any>[]).map((a) => [
        a.employee_id,
        a,
      ]),
    );

    return members.map((m) => {
      const att = attMap.get(m.id);
      const fullName =
        m.full_name || `${m.first_name_ar ?? ""} ${m.last_name_ar ?? ""}`.trim() || "";
      const parts = fullName.split(/\s+/).filter(Boolean);
      return {
        id: m.id,
        employee_no: m.employee_no || "",
        full_name: fullName,
        first_name_ar: m.first_name_ar || parts[0] || "",
        last_name_ar: m.last_name_ar || parts.slice(1).join(" ") || "",
        email: m.email || m.work_email || "",
        phone: m.phone || "",
        job_title_ar: m.job_title || m.position_title || "",
        department_name: m.department_id ? deptMap.get(m.department_id) || "" : "",
        status: m.status || "active",
        avatar_url: m.avatar_url || undefined,
        hire_date: m.hire_date || "",
        attendance_today: att
          ? {
              status: att.status,
              check_in: att.check_in ? String(att.check_in).slice(11, 16) : undefined,
              check_out: att.check_out ? String(att.check_out).slice(11, 16) : undefined,
            }
          : null,
        on_leave: m.status === "on_leave" || att?.status === "leave",
      };
    });
  }

  return Array.isArray(data) ? (data as ManagerTeamMember[]) : [];
}

export async function submitProfileChangeRequestRecord(params: {
  companyId: string;
  fieldName: string;
  requestedValue: string;
  reason: string;
  oldValue?: string;
  attachmentFileId?: string;
  attachmentName?: string;
  isDemo?: boolean;
}): Promise<{ success: boolean; id?: string; request_number?: string; error?: string }> {
  const fieldDef = PROFILE_CHANGE_FIELDS_CATALOG[params.fieldName];
  const labelAr = fieldDef?.label_ar || params.fieldName;
  const labelEn = fieldDef?.label_en || params.fieldName;

  if (isExplicitDemoMode(params.isDemo)) {
    const newReq: ProfileChangeRequest = {
      id: "pcr-" + Math.random().toString(36).substring(2, 9),
      company_id: params.companyId,
      employee_id: "emp-05",
      request_number: `PCR-2026-${String(localDemoRequests.length + 1).padStart(4, "0")}`,
      field_name: params.fieldName,
      field_label_ar: labelAr,
      field_label_en: labelEn,
      old_value: params.oldValue || null,
      requested_value: params.requestedValue,
      reason: params.reason,
      attachment_file_id: params.attachmentFileId,
      attachment_name: params.attachmentName,
      status: "pending",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    localDemoRequests = [newReq, ...localDemoRequests];
    return { success: true, id: newReq.id, request_number: newReq.request_number };
  }

  try {
    const { data, error } = await db.rpc("submit_profile_change_request", {
      p_company_id: params.companyId,
      p_field_name: params.fieldName,
      p_field_label_ar: labelAr,
      p_field_label_en: labelEn,
      p_old_value: params.oldValue || null,
      p_requested_value: params.requestedValue,
      p_reason: params.reason,
      p_attachment_file_id: params.attachmentFileId || null,
      p_attachment_name: params.attachmentName || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        return { success: false, error: error.message || "تعذر تسجيل طلب تعديل البيانات." };
      }

      const { employee: myEmp } = await resolveFallbackAuthEmployee(params.companyId || undefined);
      if (!myEmp?.id) {
        return { success: false, error: "تعذر العثور على ملف الموظف المرتبط بحسابك." };
      }

      const year = new Date().getFullYear();
      const requestNumber = `PCR-${year}-${String(Date.now()).slice(-6)}`;
      const { data: inserted, error: insertErr } = await db
        .from("employee_profile_change_requests")
        .insert({
          company_id: params.companyId || myEmp.company_id,
          employee_id: myEmp.id,
          request_number: requestNumber,
          field_name: params.fieldName,
          field_label_ar: labelAr,
          field_label_en: labelEn,
          old_value: params.oldValue || null,
          requested_value: params.requestedValue,
          reason: params.reason,
          attachment_file_id: params.attachmentFileId || null,
          attachment_name: params.attachmentName || null,
          status: "pending",
        })
        .select("id, request_number")
        .single();

      if (insertErr) {
        if (isMissingRpcOrTableError(insertErr)) {
          return {
            success: false,
            error:
              "جدول طلبات تعديل البيانات غير مفعّل في قاعدة البيانات بعد؛ يرجى من مسؤول النظام تشغيل الترحيل 0022 لتفعيل هذه الخدمة.",
          };
        }
        return { success: false, error: insertErr.message || "تعذر تسجيل طلب تعديل البيانات." };
      }

      return {
        success: true,
        id: inserted?.id,
        request_number: inserted?.request_number || requestNumber,
      };
    }

    if (data && data.success) {
      return { success: true, id: data.id, request_number: data.request_number };
    }

    return {
      success: false,
      error: data?.error || "تعذر تسجيل طلب تعديل البيانات.",
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "تعذر الاتصال بالخادم لتسجيل الطلب.",
    };
  }
}

export async function updateMyDirectProfileFieldsRecord(params: {
  companyId: string;
  phone?: string;
  personalEmail?: string;
  emergencyContact?: any;
  isDemo?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  if (isExplicitDemoMode(params.isDemo)) {
    if (params.phone) DEMO_EMPLOYEE_SELF.phone = params.phone;
    if (params.emergencyContact) DEMO_EMPLOYEE_SELF.emergency_contact = params.emergencyContact;
    return { success: true };
  }

  try {
    const { data, error } = await db.rpc("update_my_direct_profile_fields", {
      p_company_id: params.companyId,
      p_phone: params.phone || null,
      p_personal_email: params.personalEmail || null,
      p_emergency_contact: params.emergencyContact || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        return { success: false, error: error.message || "تعذر تحديث بيانات الاتصال." };
      }

      const { userId, employee: myEmp } = await resolveFallbackAuthEmployee(
        params.companyId || undefined,
      );
      if (!userId || !myEmp?.id) {
        return { success: false, error: "تعذر العثور على ملف الموظف المرتبط بحسابك." };
      }

      const updates: Record<string, unknown> = {};
      if (params.phone !== undefined) updates.phone = params.phone;
      if (params.personalEmail !== undefined) updates.personal_email = params.personalEmail;
      if (params.emergencyContact !== undefined) {
        const currentMeta =
          myEmp.metadata && typeof myEmp.metadata === "object"
            ? (myEmp.metadata as Record<string, unknown>)
            : {};
        updates.metadata = {
          ...currentMeta,
          emergency_contact: params.emergencyContact,
        };
      }

      if (Object.keys(updates).length === 0) {
        return { success: true };
      }

      const { error: updateErr } = await db
        .from("employees")
        .update(updates)
        .eq("id", myEmp.id)
        .eq("user_id", userId);

      if (updateErr) {
        return { success: false, error: updateErr.message || "تعذر تحديث بيانات الاتصال." };
      }

      return { success: true };
    }

    if (data && data.success) {
      return { success: true };
    }

    return {
      success: false,
      error: data?.error || "تعذر تحديث بيانات الاتصال.",
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "تعذر الاتصال بالخادم لتحديث البيانات.",
    };
  }
}

export async function reviewProfileChangeRequestRecord(params: {
  requestId: string;
  status: "approved" | "rejected";
  reviewNotes?: string;
  isDemo?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  if (isExplicitDemoMode(params.isDemo)) {
    localDemoRequests = localDemoRequests.map((r) =>
      r.id === params.requestId
        ? {
            ...r,
            status: params.status,
            review_notes: params.reviewNotes || null,
            reviewed_at: new Date().toISOString(),
          }
        : r,
    );
    return { success: true };
  }

  try {
    const { data, error } = await db.rpc("review_profile_change_request", {
      p_request_id: params.requestId,
      p_status: params.status,
      p_review_notes: params.reviewNotes || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        return { success: false, error: error.message || "تعذر مراجعة طلب تعديل البيانات." };
      }

      const { userId } = await resolveFallbackAuthEmployee();
      if (!userId) {
        return { success: false, error: "يلزم تسجيل الدخول لمراجعة الطلب." };
      }

      const { data: reqRow, error: fetchErr } = await db
        .from("employee_profile_change_requests")
        .select("*")
        .eq("id", params.requestId)
        .maybeSingle();

      if (fetchErr) {
        if (isMissingRpcOrTableError(fetchErr)) {
          return {
            success: false,
            error:
              "جدول طلبات تعديل البيانات غير مفعّل في قاعدة البيانات بعد؛ يرجى من مسؤول النظام تشغيل الترحيل 0022 لتفعيل المراجعة.",
          };
        }
        return { success: false, error: fetchErr.message || "تعذر مراجعة طلب تعديل البيانات." };
      }

      if (!reqRow) {
        return { success: false, error: "طلب تعديل البيانات غير موجود." };
      }

    if (reqRow.status !== "pending") {
        return { success: false, error: "تمت مراجعة هذا الطلب مسبقاً." };
      }

      const { error: updateReqErr } = await db
        .from("employee_profile_change_requests")
        .update({
          status: params.status,
          review_notes: params.reviewNotes || null,
          reviewed_by: userId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", params.requestId);

      if (updateReqErr) {
        return { success: false, error: updateReqErr.message || "تعذر تحديث حالة الطلب." };
      }

      if (params.status === "approved" && reqRow.employee_id && reqRow.field_name) {
        const allowlistedColumnMap: Record<string, string> = {
          phone: "phone",
          personal_email: "personal_email",
          bank_iban: "iban",
          bank_name: "bank_name",
          marital_status: "marital_status",
        };
        const targetCol = allowlistedColumnMap[String(reqRow.field_name)];
        if (targetCol) {
          const { error: applyErr } = await db
            .from("employees")
            .update({ [targetCol]: reqRow.requested_value })
            .eq("id", reqRow.employee_id);
          if (applyErr) {
            return { success: false, error: applyErr.message || "تعذر تطبيق التعديل على ملف الموظف." };
          }
        }
      }

      return { success: true };
    }

    if (data && data.success) {
      return { success: true };
    }

    return {
      success: false,
      error: data?.error || "تعذر مراجعة طلب تعديل البيانات.",
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "تعذر الاتصال بالخادم لمراجعة الطلب.",
    };
  }
}

// ============================================================================
// REACT QUERY HOOKS
// ============================================================================
export function useAuthenticatedEmployeeContext(companyId?: string) {
  const { isDemo, role, user } = useAuth();
  const { company } = useBootstrapData();
  const effectiveCompanyId = companyId || company?.id;

  return useQuery<AuthenticatedEmployeeContext>({
    queryKey: [...essQueryKeys.profile(effectiveCompanyId), isDemo ? "demo" : user?.id],
    enabled: isDemo || Boolean(user?.id),
    queryFn: () => fetchAuthenticatedEmployeeContextServer(effectiveCompanyId, { isDemo, role }),
    staleTime: 60 * 1000,
    retry: isDemo ? false : 1,
  });
}

export function useMyProfileChangeRequests(companyId?: string) {
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const effectiveCompanyId = companyId || company?.id;

  return useQuery({
    queryKey: essQueryKeys.myProfileChangeRequests(effectiveCompanyId),
    queryFn: () => fetchMyProfileChangeRequestsServer(effectiveCompanyId, { isDemo }),
    staleTime: 30 * 1000,
    retry: isDemo ? false : 1,
  });
}

export function useManagerTeamSummary(companyId?: string, enabled = true) {
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const effectiveCompanyId = companyId || company?.id;

  return useQuery({
    queryKey: essQueryKeys.team.summary(effectiveCompanyId),
    queryFn: () => fetchManagerTeamSummaryServer(effectiveCompanyId, { isDemo }),
    enabled,
    staleTime: 30 * 1000,
    retry: isDemo ? false : 1,
  });
}

export function useManagerTeamMembers(companyId?: string, enabled = true) {
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const effectiveCompanyId = companyId || company?.id;

  return useQuery({
    queryKey: essQueryKeys.team.members(effectiveCompanyId),
    queryFn: () => fetchManagerTeamMembersServer(effectiveCompanyId, { isDemo }),
    enabled,
    staleTime: 30 * 1000,
    retry: isDemo ? false : 1,
  });
}

export function useSubmitProfileChangeRequest() {
  const queryClient = useQueryClient();
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const currentCompanyId = company?.id;

  return useMutation({
    mutationFn: (params: {
      fieldName: string;
      requestedValue: string;
      reason: string;
      oldValue?: string;
      attachmentFileId?: string;
      attachmentName?: string;
    }) =>
      submitProfileChangeRequestRecord({
        companyId: currentCompanyId || "",
        isDemo,
        ...params,
      }),
    onSuccess: (res) => {
      if (!res.success) return;
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.myProfileChangeRequests(currentCompanyId),
      });
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.team.summary(currentCompanyId),
      });
    },
  });
}

export function useUpdateMyDirectProfileFields() {
  const queryClient = useQueryClient();
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const currentCompanyId = company?.id;

  return useMutation({
    mutationFn: (params: { phone?: string; personalEmail?: string; emergencyContact?: any }) =>
      updateMyDirectProfileFieldsRecord({
        companyId: currentCompanyId || "",
        isDemo,
        ...params,
      }),
    onSuccess: (res) => {
      if (!res.success) return;
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.profile(currentCompanyId),
      });
    },
  });
}

export function useReviewProfileChangeRequest() {
  const queryClient = useQueryClient();
  const { isDemo } = useAuth();
  const { company } = useBootstrapData();
  const currentCompanyId = company?.id;

  return useMutation({
    mutationFn: (params: { requestId: string; status: "approved" | "rejected"; reviewNotes?: string }) =>
      reviewProfileChangeRequestRecord({
        ...params,
        isDemo,
      }),
    onSuccess: (res) => {
      if (!res.success) return;
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.myProfileChangeRequests(currentCompanyId),
      });
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.team.summary(currentCompanyId),
      });
      void queryClient.invalidateQueries({
        queryKey: essQueryKeys.team.members(currentCompanyId),
      });
    },
  });
}
