/**
 * Bulk employee import from Excel — HR-only.
 * Rows are parsed in the browser; validation and insert happen here.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "../../integrations/supabase/auth-middleware";
import { assertRole } from "./guards";
import { validateImportRows, type ImportRowInput } from "./employee-import-rules";

export const importEmployeesFromExcel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { companyId: string; rows: ImportRowInput[] }) => {
    if (!Array.isArray(input?.rows) || input.rows.length === 0) throw new Error("الملف لا يحتوي على صفوف");
    if (input.rows.length > 2000) throw new Error("الحد الأقصى 2000 موظف في الملف الواحد");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await assertRole(supabase, userId, ["super_admin", "org_admin", "hr_manager"]);

    const companyId = data.companyId;
    if (!companyId || typeof companyId !== "string") throw new Error("حدد المنشأة قبل الاستيراد");
    const access = await supabase.rpc("can_access_core_company", { p_company_id: companyId });
    if (access.error || access.data !== true) throw new Error("تعذر التحقق من صلاحية الاستيراد للمنشأة");
    const existing: Array<{ employee_no: string; national_id_or_iqama: string | null }> = [];
    const deptMap = new Map<string, string | null>();
    for (let start = 0; ; start += 500) {
      const page = await supabase.from("employees").select("employee_no,national_id_or_iqama")
        .eq("company_id", companyId).order("id").range(start, start + 499);
      if (page.error) throw new Error("تعذر فحص سجلات الموظفين. لم يتم الاستيراد");
      existing.push(...page.data);
      if (page.data.length < 500) break;
    }
    for (let start = 0; ; start += 500) {
      const page = await supabase.from("departments").select("id,name").eq("company_id", companyId)
        .order("id").range(start, start + 499);
      if (page.error) throw new Error("تعذر فحص الأقسام. لم يتم الاستيراد");
      for (const d of page.data) {
        const key = d.name.trim().toLowerCase();
        deptMap.set(key, deptMap.has(key) ? null : d.id);
      }
      if (page.data.length < 500) break;
    }

    const { valid, errors } = validateImportRows(data.rows, {
      existingNos: new Set((existing ?? []).map((e: any) => String(e.employee_no))),
      existingIds: new Set((existing ?? []).map((e: any) => e.national_id_or_iqama).filter(Boolean)),
    });

    const records = valid.flatMap(r => {
      const departmentId = deptMap.get(r.department.toLowerCase());
      if (r.department && !departmentId) {
        errors.push({ row: r.row, message: "القسم غير موجود أو اسمه مكرر داخل المنشأة" });
        return [];
      }
      return [{ ...r.record, department_id: departmentId ?? null, company_id: companyId, created_by: userId }];
    });
    if (errors.length) return { inserted: 0, failed: data.rows.length, errors: errors.slice(0, 200) };

    // One request keeps a rejected row from leaving the file half imported.
    const { error } = await supabase.from("employees").insert(records as any);
    if (error) throw new Error(error.code === "23505"
      ? "أحد السجلات مكرر في النظام. لم يتم استيراد الملف"
      : "تعذر حفظ الملف. راجع البيانات والصلاحيات قبل إعادة المحاولة");
    return { inserted: records.length, failed: 0, errors: [] };
  });
