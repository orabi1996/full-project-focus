/**
 * Bulk Excel import server functions for Phase 2 HR operational modules:
 * - leave_balances (رفع أرصدة الإجازات) -> public.leave_balances (upsert by employee_id + leave_type_id + year)
 * - loans (رفع السلف والقروض) -> public.loans (matching Lovable Cloud live schema with safe column fallback)
 *
 * Rows are parsed in the browser; validation, tenant/role checks, employee & leave-type resolution,
 * and database writes execute here under the authenticated RLS client.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "../../integrations/supabase/auth-middleware";
import { assertRole, round2 } from "./guards";
import {
  BULK_PHASE2_MODULES,
  validatePhase2Rows,
  type BulkExcelMode,
  type BulkExcelPhase2ModuleId,
  type BulkRowError,
} from "./bulk-excel-phase2-rules";

export interface BulkPhase2ImportInput {
  companyId: string;
  moduleId: BulkExcelPhase2ModuleId;
  mode?: BulkExcelMode;
  rows: Record<string, unknown>[];
}

export interface BulkPhase2ImportResult {
  moduleId: BulkExcelPhase2ModuleId;
  mode: BulkExcelMode;
  inserted: number;
  updated: number;
  failed: number;
  errors: BulkRowError[];
}

interface CompanyEmployeeRef {
  id: string;
  employee_no: string;
}

interface LeaveTypeRef {
  id: string;
  code: string;
  name_ar: string;
  name_en: string | null;
  name: string | null;
  company_id: string | null;
}

interface ExistingLeaveBalanceRow {
  id: string;
  employee_id: string;
  leave_type_id: string;
  year: number | null;
  reserved_days: number | null;
}

const VALID_PHASE2_MODULE_IDS = new Set<string>(Object.keys(BULK_PHASE2_MODULES));

const CORE_LEAVE_BALANCE_COLUMNS = new Set([
  "employee_id",
  "leave_type_id",
  "annual_entitlement",
  "accrued_days",
  "used_days",
  "carried_over_days",
]);

const CORE_LOAN_COLUMNS = new Set([
  "employee_id",
  "loan_type",
  "principal_amount",
  "monthly_installment",
  "total_installments",
  "paid_installments",
  "remaining_balance",
  "status",
]);

const LOVABLE_LOAN_COLUMNS = new Set([
  ...CORE_LOAN_COLUMNS,
  "approved_amount",
  "approved_by",
  "decided_at",
  "decision_note",
  "installment_amount",
  "installments_total",
  "installments_paid",
  "outstanding_amount",
  "total_paid",
  "reason",
  "requested_at",
]);

function normalizeLookupText(val: unknown): string {
  return typeof val === "string" ? val.trim().replace(/\s+/g, " ").toLowerCase() : "";
}

function normalizeArabicLoose(val: string): string {
  return normalizeLookupText(val)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code ?? "");
  if (code === "PGRST204" || code === "42703") return true;
  const msg = String(error.message ?? "");
  return /could not find the ['"][^'"]+['"] column|column .* does not exist|schema cache/i.test(msg);
}

function extractMissingColumnName(error: { message?: string } | null): string | null {
  const msg = String(error?.message ?? "");
  if (!msg) return null;

  const pgrstMatch = msg.match(/Could not find the ['"]([a-zA-Z0-9_]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];

  const pgMatch = msg.match(
    /column ["']?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)["']? (?:of relation ["'][^"']+["'] )?does not exist/i,
  );
  if (pgMatch?.[1]) return pgMatch[1];

  return null;
}

function omitColumns(
  row: Record<string, unknown>,
  droppedColumns: Set<string>,
): Record<string, unknown> {
  if (droppedColumns.size === 0) return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!droppedColumns.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

function pickColumns(
  row: Record<string, unknown>,
  allowedColumns: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (allowedColumns.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

function registerLeaveTypeKeys(map: Map<string, LeaveTypeRef>, lt: LeaveTypeRef): void {
  const candidates = [lt.code, lt.name_ar, lt.name_en, lt.name];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const exact = normalizeLookupText(candidate);
    if (exact) map.set(exact, lt);
    const loose = normalizeArabicLoose(candidate);
    if (loose) map.set(loose, lt);
  }
}

export const importBulkPhase2FromExcel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: BulkPhase2ImportInput) => {
    const moduleId = input?.moduleId;
    if (!moduleId || typeof moduleId !== "string" || !VALID_PHASE2_MODULE_IDS.has(moduleId)) {
      throw new Error("نوع وحدة الاستيراد غير صالح");
    }
    if (!input?.companyId || typeof input.companyId !== "string" || !input.companyId.trim()) {
      throw new Error("حدد المنشأة قبل الاستيراد");
    }
    if (!Array.isArray(input?.rows) || input.rows.length === 0) {
      throw new Error("الملف لا يحتوي على صفوف للاستيراد");
    }
    if (input.rows.length > 2000) {
      throw new Error("الحد الأقصى 2000 صف في الملف الواحد");
    }

    const typedModuleId = moduleId as BulkExcelPhase2ModuleId;
    const meta = BULK_PHASE2_MODULES[typedModuleId];
    const mode: BulkExcelMode =
      meta.supportsUpsert && input.mode !== "insert" ? "upsert" : "insert";

    return {
      companyId: input.companyId.trim(),
      moduleId: typedModuleId,
      mode,
      rows: input.rows,
    };
  })
  .handler(async ({ data, context }): Promise<BulkPhase2ImportResult> => {
    const { supabase, userId } = context;
    const { companyId, moduleId, mode, rows } = data;

    await assertRole(supabase, userId, ["super_admin", "hr_manager", "payroll_officer"]);

    const access = await supabase.rpc("can_access_core_company", { p_company_id: companyId });
    if (access.error || access.data !== true) {
      throw new Error("تعذر التحقق من صلاحية الاستيراد لهذه المنشأة");
    }

    // 1. Pure schema & field validation (fail-fast before any DB reads/writes)
    const { valid, errors } = validatePhase2Rows(moduleId, rows);
    if (errors.length > 0) {
      return {
        moduleId,
        mode,
        inserted: 0,
        updated: 0,
        failed: rows.length,
        errors,
      };
    }

    // 2. Load all company employees paged by 500
    const employees: CompanyEmployeeRef[] = [];
    for (let start = 0; ; start += 500) {
      const page = await supabase
        .from("employees")
        .select("id, employee_no")
        .eq("company_id", companyId)
        .order("id")
        .range(start, start + 499);
      if (page.error) {
        throw new Error("تعذر فحص سجلات الموظفين في المنشأة. لم يتم الاستيراد");
      }
      employees.push(...((page.data ?? []) as CompanyEmployeeRef[]));
      if ((page.data ?? []).length < 500) break;
    }

    const employeeMap = new Map<string, CompanyEmployeeRef>();
    for (const emp of employees) {
      if (emp.employee_no) {
        employeeMap.set(normalizeLookupText(emp.employee_no), emp);
      }
    }

    const nowIso = new Date().toISOString();
    const untypedClient = supabase as unknown as {
      from: (table: string) => any;
    };

    // 3. Module: leave_balances (upsert by employee_id + leave_type_id + year)
    if (moduleId === "leave_balances") {
      let leaveTypesRes = await supabase
        .from("leave_types")
        .select("id, code, name_ar, name_en, name, company_id")
        .or(`company_id.eq.${companyId},company_id.is.null`);

      if (leaveTypesRes.error && isMissingColumnError(leaveTypesRes.error)) {
        leaveTypesRes = await untypedClient
          .from("leave_types")
          .select("id, code, name_ar, name_en, name");
      }

      if (leaveTypesRes.error) {
        throw new Error("تعذر قراءة أنواع الإجازات المعرفة في النظام. لم يتم الاستيراد");
      }

      const allLeaveTypes = (leaveTypesRes.data ?? []) as LeaveTypeRef[];
      const leaveTypeMap = new Map<string, LeaveTypeRef>();
      // Global leave types first, then company-specific overrides
      for (const lt of allLeaveTypes) {
        if (!lt.company_id) registerLeaveTypeKeys(leaveTypeMap, lt);
      }
      for (const lt of allLeaveTypes) {
        if (lt.company_id === companyId) registerLeaveTypeKeys(leaveTypeMap, lt);
      }

      const resolutionErrors: BulkRowError[] = [];
      const resolvedRows: Array<{
        row: number;
        employee: CompanyEmployeeRef;
        leaveType: LeaveTypeRef;
        year: number;
        entitledDays: number;
        usedDays: number;
        carriedOverDays: number;
      }> = [];

      for (const item of valid) {
        const emp = employeeMap.get(normalizeLookupText(item.employeeNo));
        const rawCode = String(item.record.leave_type_code ?? "");
        const leaveType =
          leaveTypeMap.get(normalizeLookupText(rawCode)) ??
          leaveTypeMap.get(normalizeArabicLoose(rawCode));

        const rowProblems: string[] = [];
        if (!emp) {
          rowProblems.push(`الرقم الوظيفي «${item.employeeNo}» غير موجود في هذه المنشأة`);
        }
        if (!leaveType) {
          rowProblems.push(`نوع الإجازة «${rawCode}» غير معرف في النظام`);
        }

        if (rowProblems.length > 0) {
          resolutionErrors.push({ row: item.row, message: rowProblems.join("، ") });
          continue;
        }

        resolvedRows.push({
          row: item.row,
          employee: emp!,
          leaveType: leaveType!,
          year: Number(item.record.year),
          entitledDays: round2(Number(item.record.entitled_days)),
          usedDays: round2(Number(item.record.used_days ?? 0)),
          carriedOverDays: round2(Number(item.record.carried_over_days ?? 0)),
        });
      }

      if (resolutionErrors.length > 0) {
        return {
          moduleId,
          mode,
          inserted: 0,
          updated: 0,
          failed: rows.length,
          errors: resolutionErrors,
        };
      }

      // Pre-load existing balances for all referenced employees
      const uniqueEmployeeIds = Array.from(new Set(resolvedRows.map((r) => r.employee.id)));
      const existingByEmpTypeYear = new Map<string, ExistingLeaveBalanceRow>();
      const existingByEmpType = new Map<string, ExistingLeaveBalanceRow>();

      for (let i = 0; i < uniqueEmployeeIds.length; i += 200) {
        const chunkIds = uniqueEmployeeIds.slice(i, i + 200);
        let existingRes = await supabase
          .from("leave_balances")
          .select("id, employee_id, leave_type_id, year, reserved_days")
          .in("employee_id", chunkIds);

        if (existingRes.error && isMissingColumnError(existingRes.error)) {
          existingRes = await untypedClient
            .from("leave_balances")
            .select("id, employee_id, leave_type_id, reserved_days")
            .in("employee_id", chunkIds);
        }

        if (existingRes.error) {
          throw new Error("تعذر قراءة أرصدة الإجازات الحالية. لم يتم الاستيراد");
        }

        for (const existing of (existingRes.data ?? []) as ExistingLeaveBalanceRow[]) {
          if (!existing.employee_id || !existing.leave_type_id) continue;
          const empTypeKey = `${existing.employee_id}::${existing.leave_type_id}`;
          if (!existingByEmpType.has(empTypeKey)) {
            existingByEmpType.set(empTypeKey, existing);
          }
          if (existing.year !== null && existing.year !== undefined) {
            existingByEmpTypeYear.set(`${empTypeKey}::${existing.year}`, existing);
          }
        }
      }

      const droppedLeaveCols = new Set<string>();
      let inserted = 0;
      let updated = 0;

      const writeLeaveBalance = async (
        action: "insert" | "update",
        payload: Record<string, unknown>,
        targetId?: string,
      ): Promise<{ id?: string; error: { code?: string; message?: string } | null }> => {
        for (let attempt = 0; attempt < 8; attempt++) {
          const cleanPayload = omitColumns(payload, droppedLeaveCols);
          const res =
            action === "update"
              ? await untypedClient
                  .from("leave_balances")
                  .update(cleanPayload)
                  .eq("id", targetId!)
                  .select("id")
                  .maybeSingle()
              : await untypedClient
                  .from("leave_balances")
                  .insert(cleanPayload)
                  .select("id")
                  .maybeSingle();

          if (!res.error) {
            return { id: res.data?.id as string | undefined, error: null };
          }

          if (isMissingColumnError(res.error)) {
            const missingCol = extractMissingColumnName(res.error);
            if (missingCol && !CORE_LEAVE_BALANCE_COLUMNS.has(missingCol)) {
              droppedLeaveCols.add(missingCol);
              continue;
            }
          }

          return { error: res.error };
        }
        return { error: { message: "تعذر مطابقة أعمدة جدول أرصدة الإجازات" } };
      };

      for (const item of resolvedRows) {
        const empTypeKey = `${item.employee.id}::${item.leaveType.id}`;
        const exactKey = `${empTypeKey}::${item.year}`;
        const existing = existingByEmpTypeYear.get(exactKey);
        const reservedDays = round2(Number(existing?.reserved_days ?? 0));
        const availableBalance = round2(
          Math.max(0, item.entitledDays + item.carriedOverDays - item.usedDays - reservedDays),
        );

        const basePayload: Record<string, unknown> = {
          company_id: companyId,
          employee_id: item.employee.id,
          leave_type_id: item.leaveType.id,
          year: item.year,
          annual_entitlement: item.entitledDays,
          accrued_days: item.entitledDays,
          used_days: item.usedDays,
          reserved_days: reservedDays,
          carried_over_days: item.carriedOverDays,
          balance: availableBalance,
          updated_at: nowIso,
        };

        if (existing) {
          const updatePayload = { ...basePayload };
          delete updatePayload.employee_id;
          delete updatePayload.leave_type_id;

          const res = await writeLeaveBalance("update", updatePayload, existing.id);
          if (res.error) {
            throw new Error(`تعذر تحديث رصيد الإجازة في الصف ${item.row}: ${res.error.message}`);
          }
          updated += 1;
          continue;
        }

        const insRes = await writeLeaveBalance("insert", basePayload);
        if (insRes.error && String(insRes.error.code ?? "") === "23505") {
          // Handle legacy unique constraint (employee_id, leave_type_id) or concurrent insert
          const fallbackExisting = existingByEmpType.get(empTypeKey);
          if (fallbackExisting) {
            const updatePayload = { ...basePayload };
            delete updatePayload.employee_id;
            delete updatePayload.leave_type_id;
            const retryUpd = await writeLeaveBalance("update", updatePayload, fallbackExisting.id);
            if (retryUpd.error) {
              throw new Error(
                `تعذر تحديث رصيد الإجازة في الصف ${item.row}: ${retryUpd.error.message}`,
              );
            }
            existingByEmpTypeYear.set(exactKey, {
              ...fallbackExisting,
              year: item.year,
            });
            updated += 1;
            continue;
          }
        }

        if (insRes.error) {
          throw new Error(`تعذر حفظ رصيد الإجازة في الصف ${item.row}: ${insRes.error.message}`);
        }

        const createdRecord: ExistingLeaveBalanceRow = {
          id: insRes.id ?? "",
          employee_id: item.employee.id,
          leave_type_id: item.leaveType.id,
          year: item.year,
          reserved_days: reservedDays,
        };
        if (createdRecord.id) {
          existingByEmpTypeYear.set(exactKey, createdRecord);
          if (!existingByEmpType.has(empTypeKey)) {
            existingByEmpType.set(empTypeKey, createdRecord);
          }
        }
        inserted += 1;
      }

      return {
        moduleId,
        mode,
        inserted,
        updated,
        failed: 0,
        errors: [],
      };
    }

    // 4. Module: loans (insert into public.loans matching Lovable Cloud live schema + safe fallback)
    const missingEmployeeErrors: BulkRowError[] = [];
    for (const item of valid) {
      if (!employeeMap.has(normalizeLookupText(item.employeeNo))) {
        missingEmployeeErrors.push({
          row: item.row,
          message: `الرقم الوظيفي «${item.employeeNo}» غير موجود في هذه المنشأة`,
        });
      }
    }
    if (missingEmployeeErrors.length > 0) {
      return {
        moduleId,
        mode,
        inserted: 0,
        updated: 0,
        failed: rows.length,
        errors: missingEmployeeErrors,
      };
    }

    const preparedLoanRows: Record<string, unknown>[] = valid.map((item) => {
      const emp = employeeMap.get(normalizeLookupText(item.employeeNo))!;
      const rec = item.record;
      const amount = round2(Number(rec.amount));
      const installmentsCount = Number(rec.installments_count);
      const monthlyInstallment = round2(Number(rec.monthly_installment));
      const remainingAmount = round2(Number(rec.remaining_amount));
      const status = String(rec.status);
      const startDate = String(rec.start_date);
      const notes = (rec.notes as string | null) ?? null;

      const totalPaid = round2(Math.max(0, amount - remainingAmount));
      const paidInstallments =
        status === "paid"
          ? installmentsCount
          : monthlyInstallment > 0 && totalPaid > 0
            ? Math.min(installmentsCount, Math.floor(totalPaid / monthlyInstallment))
            : 0;
      const isDecided = status === "approved" || status === "active" || status === "paid";

      return {
        // Optional enterprise-migrated column (auto-stripped on Lovable Cloud if absent)
        company_id: companyId,
        // Exact Lovable Cloud public.loans columns (src/integrations/supabase/types.ts)
        employee_id: emp.id,
        loan_type: String(rec.loan_type),
        principal_amount: amount,
        approved_amount: isDecided ? amount : null,
        approved_by: isDecided ? userId : null,
        decided_at: isDecided ? nowIso : null,
        decision_note: `بداية الاستقطاع: ${startDate}`,
        monthly_installment: monthlyInstallment,
        installment_amount: monthlyInstallment,
        total_installments: installmentsCount,
        installments_total: installmentsCount,
        paid_installments: paidInstallments,
        installments_paid: paidInstallments,
        remaining_balance: remainingAmount,
        outstanding_amount: remainingAmount,
        total_paid: totalPaid,
        reason: notes ?? `بداية الاستقطاع: ${startDate}`,
        requested_at: `${startDate}T00:00:00.000Z`,
        status,
      };
    });

    const droppedLoanCols = new Set<string>();
    let useLovableOnly = false;
    let useCoreOnly = false;

    const insertLoansChunk = async (chunk: Record<string, unknown>[]): Promise<void> => {
      for (let attempt = 0; attempt < 20; attempt++) {
        const shaped = chunk.map((row) => {
          if (useCoreOnly) return pickColumns(row, CORE_LOAN_COLUMNS);
          const base = useLovableOnly ? pickColumns(row, LOVABLE_LOAN_COLUMNS) : row;
          return omitColumns(base, droppedLoanCols);
        });

        const { error } = await untypedClient.from("loans").insert(shaped);
        if (!error) return;

        if (isMissingColumnError(error)) {
          const missingCol = extractMissingColumnName(error);
          if (missingCol && !CORE_LOAN_COLUMNS.has(missingCol) && !droppedLoanCols.has(missingCol)) {
            droppedLoanCols.add(missingCol);
            continue;
          }
          if (!useLovableOnly) {
            useLovableOnly = true;
            continue;
          }
          if (!useCoreOnly) {
            useCoreOnly = true;
            continue;
          }
        }

        throw new Error(`تعذر حفظ بيانات السلف والقروض: ${error.message}`);
      }

      throw new Error("تعذر مطابقة أعمدة جدول السلف والقروض أثناء الاستيراد");
    };

    for (let i = 0; i < preparedLoanRows.length; i += 200) {
      const chunk = preparedLoanRows.slice(i, i + 200);
      await insertLoansChunk(chunk);
    }

    return {
      moduleId,
      mode,
      inserted: preparedLoanRows.length,
      updated: 0,
      failed: 0,
      errors: [],
    };
  });
