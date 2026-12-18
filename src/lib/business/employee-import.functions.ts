/**
 * Bulk employee import from Excel — HR-only.
 * Supports Insert-only and Bulk Upsert (match by employee_no or national_id_or_iqama within company).
 * Rows are parsed in the browser; validation and database writes happen here.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "../../integrations/supabase/auth-middleware";
import { assertRole } from "./guards";
import { validateImportRows, type ImportRowInput } from "./employee-import-rules";

export type EmployeeImportMode = "insert" | "upsert";

export interface ImportRowError {
  row: number;
  message: string;
}

export interface EmployeeImportResult {
  mode: EmployeeImportMode;
  inserted: number;
  updated: number;
  failed: number;
  errors: ImportRowError[];
}

interface ExistingEmployeeKey {
  id: string;
  employee_no: string;
  national_id_or_iqama: string | null;
}

export const importEmployeesFromExcel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { companyId: string; rows: ImportRowInput[]; mode?: EmployeeImportMode }) => {
    if (!Array.isArray(input?.rows) || input.rows.length === 0) throw new Error("الملف لا يحتوي على صفوف");
    if (input.rows.length > 2000) throw new Error("الحد الأقصى 2000 موظف في الملف الواحد");
    const mode: EmployeeImportMode = input.mode === "upsert" ? "upsert" : "insert";
    return { companyId: input.companyId, rows: input.rows, mode };
  })
  .handler(async ({ data, context }): Promise<EmployeeImportResult> => {
    const { supabase, userId } = context;
    await assertRole(supabase, userId, ["super_admin", "hr_manager"]);

    const mode: EmployeeImportMode = data.mode ?? "insert";
    const companyId = data.companyId;
    if (!companyId || typeof companyId !== "string") throw new Error("حدد المنشأة قبل الاستيراد");
    const access = await supabase.rpc("can_access_core_company", { p_company_id: companyId });
    if (access.error || access.data !== true) throw new Error("تعذر التحقق من صلاحية الاستيراد للمنشأة");

    const existing: ExistingEmployeeKey[] = [];
    const deptMap = new Map<string, string | null>();
    for (let start = 0; ; start += 500) {
      const page = await supabase
        .from("employees")
        .select("id, employee_no, national_id_or_iqama")
        .eq("company_id", companyId)
        .order("id")
        .range(start, start + 499);
      if (page.error) throw new Error("تعذر فحص سجلات الموظفين. لم يتم الاستيراد");
      existing.push(...((page.data ?? []) as ExistingEmployeeKey[]));
      if ((page.data ?? []).length < 500) break;
    }
    for (let start = 0; ; start += 500) {
      const page = await supabase
        .from("departments")
        .select("id, name")
        .eq("company_id", companyId)
        .order("id")
        .range(start, start + 499);
      if (page.error) throw new Error("تعذر فحص الأقسام. لم يتم الاستيراد");
      for (const d of (page.data ?? []) as { id: string; name: string }[]) {
        const key = d.name.trim().toLowerCase();
        deptMap.set(key, deptMap.has(key) ? null : d.id);
      }
      if ((page.data ?? []).length < 500) break;
    }

    const existingByNo = new Map<string, ExistingEmployeeKey>();
    const existingByNid = new Map<string, ExistingEmployeeKey>();
    for (const emp of existing) {
      if (emp.employee_no) existingByNo.set(String(emp.employee_no), emp);
      if (emp.national_id_or_iqama) existingByNid.set(String(emp.national_id_or_iqama), emp);
    }

    const { valid, errors } =
      mode === "upsert"
        ? validateImportRows(data.rows)
        : validateImportRows(data.rows, {
            existingNos: new Set(existingByNo.keys()),
            existingIds: new Set(existingByNid.keys()),
          });

    if (mode === "insert") {
      const records = valid.flatMap((r) => {
        const departmentId = r.department ? deptMap.get(r.department.toLowerCase()) : undefined;
        if (r.department && !departmentId) {
          errors.push({ row: r.row, message: "القسم غير موجود أو اسمه مكرر داخل المنشأة" });
          return [];
        }
        return [
          {
            ...r.record,
            department_id: departmentId ?? null,
            company_id: companyId,
            created_by: userId,
          },
        ];
      });
      if (errors.length) {
        return { mode, inserted: 0, updated: 0, failed: data.rows.length, errors };
      }

      // One request keeps a rejected row from leaving the file half imported.
      const { error } = await supabase.from("employees").insert(records as any);
      if (error) {
        throw new Error(
          error.code === "23505"
            ? "أحد السجلات مكرر في النظام. لم يتم استيراد الملف"
            : "تعذر حفظ الملف. راجع البيانات والصلاحيات قبل إعادة المحاولة",
        );
      }
      return { mode, inserted: records.length, updated: 0, failed: 0, errors: [] };
    }

    const toInsert: { row: number; payload: Record<string, unknown> }[] = [];
    const toUpdate: {
      row: number;
      existingId: string;
      employeeNo: string;
      payload: Record<string, unknown>;
    }[] = [];

    for (const r of valid) {
      const empNo = String(r.record.employee_no);
      const nid = r.record.national_id_or_iqama ? String(r.record.national_id_or_iqama) : null;
      const departmentId = r.department ? deptMap.get(r.department.toLowerCase()) ?? null : null;
      if (r.department && !departmentId) {
        errors.push({ row: r.row, message: "القسم غير موجود أو اسمه مكرر داخل المنشأة" });
        continue;
      }

      const matchByNo = existingByNo.get(empNo);
      const matchByNid = nid ? existingByNid.get(nid) : undefined;

      if (matchByNo && matchByNid && matchByNo.id !== matchByNid.id) {
        errors.push({
          row: r.row,
          message: "تعارض في التحديث: الرقم الوظيفي ورقم الهوية/الإقامة يعودان لموظفين مختلفين في النظام",
        });
        continue;
      }

      const matched = matchByNo ?? matchByNid;
      if (matched) {
        // Safe update payload: never overwrite employee status or blank out existing optional columns
        const updatePayload: Record<string, unknown> = {
          full_name: r.record.full_name,
          job_title: r.record.job_title,
          hire_date: r.record.hire_date,
          basic_salary: r.record.basic_salary,
          total_salary: r.record.total_salary,
          contract_type: r.record.contract_type,
        };
        if (r.department) updatePayload.department_id = departmentId;
        if (r.record.email) updatePayload.email = r.record.email;
        if (r.record.phone) updatePayload.phone = r.record.phone;
        if (r.record.national_id_or_iqama) updatePayload.national_id_or_iqama = r.record.national_id_or_iqama;
        if (r.record.nationality) updatePayload.nationality = r.record.nationality;
        if (r.record.gender) updatePayload.gender = r.record.gender;
        if (r.record.birth_date) updatePayload.birth_date = r.record.birth_date;
        if (r.record.iban) updatePayload.iban = r.record.iban;
        if (r.record.bank_name) updatePayload.bank_name = r.record.bank_name;

        toUpdate.push({
          row: r.row,
          existingId: matched.id,
          employeeNo: empNo,
          payload: updatePayload,
        });
        continue;
      }

      toInsert.push({
        row: r.row,
        payload: {
          ...r.record,
          company_id: companyId,
          department_id: departmentId,
          created_by: userId,
        },
      });
    }

    let inserted = 0;
    for (let i = 0; i < toInsert.length; i += 200) {
      const chunk = toInsert.slice(i, i + 200);
      const { error } = await supabase.from("employees").insert(chunk.map((c) => c.payload) as any);
      if (error) {
        for (const item of chunk) {
          errors.push({
            row: item.row,
            message: `تعذر حفظ السجل ضمن الدفعة: ${error.message}`,
          });
        }
      } else {
        inserted += chunk.length;
      }
    }

    let updated = 0;
    for (const item of toUpdate) {
      const { error } = await supabase
        .from("employees")
        .update(item.payload as any)
        .eq("id", item.existingId)
        .eq("company_id", companyId);
      if (error) {
        errors.push({
          row: item.row,
          message: `تعذر تحديث الموظف (${item.employeeNo}): ${error.message}`,
        });
      } else {
        updated += 1;
      }
    }

    const succeeded = inserted + updated;
    return {
      mode,
      inserted,
      updated,
      failed: Math.max(0, data.rows.length - succeeded),
      errors,
    };
  });
