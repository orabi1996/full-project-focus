/**
 * Bulk Excel import server functions for HR operational modules:
 * - earnings (إضافة استحقاق)
 * - deductions (إضافة استقطاع)
 * - contracts (إضافة وتحديث العقود)
 * - bank_accounts (إضافة الحسابات البنكية)
 * - dependents (بيانات المرافقين)
 *
 * Rows are parsed in the browser; validation, tenant/role checks, employee matching,
 * and database writes execute here under the authenticated RLS client.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "../../integrations/supabase/auth-middleware";
import type { Json } from "../../integrations/supabase/types";
import { assertRole, round2 } from "./guards";
import {
  BULK_EXCEL_MODULES,
  validateBulkModuleRows,
  type BulkExcelMode,
  type BulkExcelModuleId,
  type BulkRowError,
  type BulkValidRow,
} from "./bulk-excel-modules-rules";

export interface BulkExcelImportInput {
  companyId: string;
  moduleId: BulkExcelModuleId;
  mode?: BulkExcelMode;
  rows: Record<string, unknown>[];
}

export interface BulkExcelImportResult {
  moduleId: BulkExcelModuleId;
  mode: BulkExcelMode;
  inserted: number;
  updated: number;
  failed: number;
  errors: BulkRowError[];
}

export type BulkModuleImportResult = BulkExcelImportResult;

interface CompanyEmployeeRow {
  id: string;
  employee_no: string;
  basic_salary: number;
  total_salary: number;
  bank_name: string | null;
  iban: string | null;
  contract_type: string;
  probation_end_date: string | null;
  metadata: Record<string, unknown> | null;
}

const VALID_MODULE_IDS = new Set<string>(Object.keys(BULK_EXCEL_MODULES));

const OPTIONAL_TABLE_IGNORABLE_CODES = new Set([
  "42P01", // undefined_table (not yet migrated)
  "PGRST205", // PostgREST table missing from schema cache
  "PGRST204", // PostgREST column missing from schema cache
  "42703", // undefined_column
  "42501", // RLS / privilege mismatch on optional secondary table
  "23502", // not_null_violation on legacy optional table schema
  "23514", // check_violation on legacy optional table schema
]);

function isOptionalTableIgnorableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code && OPTIONAL_TABLE_IGNORABLE_CODES.has(error.code)) return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("schema cache");
}

function asMetaObject(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return { ...(val as Record<string, unknown>) };
  }
  return {};
}

function asMetaArray(val: unknown): Record<string, unknown>[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
    .map((item) => ({ ...item }));
}

function normalizeMatchText(val: unknown): string {
  return typeof val === "string" ? val.trim().replace(/\s+/g, " ").toLowerCase() : "";
}

function mapDependentRelationshipForSql(relationship: string): "spouse" | "child" | "parent" | "other" {
  if (relationship === "spouse") return "spouse";
  if (relationship === "son" || relationship === "daughter") return "child";
  if (relationship === "father" || relationship === "mother") return "parent";
  return "other";
}

function groupByEmployeeId(
  valid: BulkValidRow[],
  employeeMap: Map<string, CompanyEmployeeRow>,
): Map<string, { employee: CompanyEmployeeRow; rows: BulkValidRow[] }> {
  const grouped = new Map<string, { employee: CompanyEmployeeRow; rows: BulkValidRow[] }>();
  for (const item of valid) {
    const emp = employeeMap.get(item.employeeNo.trim().toLowerCase());
    if (!emp) continue;
    const bucket = grouped.get(emp.id);
    if (bucket) {
      bucket.rows.push(item);
    } else {
      grouped.set(emp.id, { employee: emp, rows: [item] });
    }
  }
  return grouped;
}

export const importBulkModuleFromExcel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: BulkExcelImportInput) => {
    const moduleId = input?.moduleId;
    if (!moduleId || typeof moduleId !== "string" || !VALID_MODULE_IDS.has(moduleId)) {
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

    const typedModuleId = moduleId as BulkExcelModuleId;
    const meta = BULK_EXCEL_MODULES[typedModuleId];
    const mode: BulkExcelMode =
      meta.supportsUpsert && input.mode === "upsert" ? "upsert" : "insert";

    return {
      companyId: input.companyId.trim(),
      moduleId: typedModuleId,
      mode,
      rows: input.rows,
    };
  })
  .handler(async ({ data, context }): Promise<BulkExcelImportResult> => {
    const { supabase, userId } = context;
    const { companyId, moduleId, mode, rows } = data;

    await assertRole(supabase, userId, ["super_admin", "hr_manager", "payroll_officer"]);

    const access = await supabase.rpc("can_access_core_company", { p_company_id: companyId });
    if (access.error || access.data !== true) {
      throw new Error("تعذر التحقق من صلاحية الاستيراد لهذه المنشأة");
    }

    // 1. Pure schema & field validation (fail-fast before any DB writes)
    const { valid, errors } = validateBulkModuleRows(moduleId, rows);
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
    const employees: CompanyEmployeeRow[] = [];
    for (let start = 0; ; start += 500) {
      const page = await supabase
        .from("employees")
        .select(
          "id, employee_no, basic_salary, total_salary, bank_name, iban, contract_type, probation_end_date, metadata",
        )
        .eq("company_id", companyId)
        .order("id")
        .range(start, start + 499);
      if (page.error) {
        throw new Error("تعذر فحص سجلات الموظفين في المنشأة. لم يتم الاستيراد");
      }
      employees.push(...((page.data ?? []) as unknown as CompanyEmployeeRow[]));
      if ((page.data ?? []).length < 500) break;
    }

    const employeeMap = new Map<string, CompanyEmployeeRow>();
    for (const emp of employees) {
      if (emp.employee_no) {
        employeeMap.set(String(emp.employee_no).trim().toLowerCase(), emp);
      }
    }

    // 3. Verify every row's employeeNo exists in this company before writing anything
    const missingErrors: BulkRowError[] = [];
    for (const item of valid) {
      if (!employeeMap.has(item.employeeNo.trim().toLowerCase())) {
        missingErrors.push({
          row: item.row,
          message: `الرقم الوظيفي «${item.employeeNo}» غير موجود في هذه المنشأة`,
        });
      }
    }
    if (missingErrors.length > 0) {
      return {
        moduleId,
        mode,
        inserted: 0,
        updated: 0,
        failed: rows.length,
        errors: missingErrors,
      };
    }

    const nowIso = new Date().toISOString();
    const grouped = groupByEmployeeId(valid, employeeMap);
    const untypedClient = supabase as unknown as {
      from: (table: string) => any;
    };

    // 4. Persist cleanly per module
    if (moduleId === "earnings" || moduleId === "deductions") {
      const adjustmentType = moduleId === "earnings" ? "earning" : "deduction";
      const metaKey = moduleId === "earnings" ? "earnings" : "deductions";

      const preparedTableRows: Record<string, unknown>[] = [];
      const metaUpdates: Array<{ employeeId: string; metadata: Record<string, unknown> }> = [];

      for (const { employee, rows: empRows } of grouped.values()) {
        const meta = asMetaObject(employee.metadata);
        const existingList = asMetaArray(meta[metaKey]);

        for (const item of empRows) {
          const rec = item.record;
          const id = crypto.randomUUID();
          const structured = {
            id,
            type: adjustmentType,
            titleAr: String(rec.title_ar),
            category: String(rec.category),
            amount: round2(Number(rec.amount)),
            recurrence: String(rec.recurrence),
            effectiveDate: String(rec.effective_date),
            payrollMonth: String(rec.payroll_month),
            notes: (rec.notes as string | null) ?? null,
            createdAt: nowIso,
          };

          existingList.push(structured);
          preparedTableRows.push({
            id,
            company_id: companyId,
            employee_id: employee.id,
            adjustment_type: adjustmentType,
            title_ar: structured.titleAr,
            category: structured.category,
            amount: structured.amount,
            recurrence: structured.recurrence,
            effective_date: structured.effectiveDate,
            payroll_month: structured.payrollMonth,
            notes: structured.notes,
            created_by: userId,
          });
        }

        meta[metaKey] = existingList;
        metaUpdates.push({ employeeId: employee.id, metadata: meta });
      }

      // Opportunistic write to public.employee_payroll_adjustments (safe if not yet migrated)
      try {
        for (let i = 0; i < preparedTableRows.length; i += 200) {
          const chunk = preparedTableRows.slice(i, i + 200);
          const { error } = await untypedClient
            .from("employee_payroll_adjustments")
            .insert(chunk);
          if (error) {
            if (isOptionalTableIgnorableError(error)) break;
            break;
          }
        }
      } catch {
        // Optional secondary table unavailable; canonical persistence continues on employees.metadata
      }

      // Always persist structured items into employees.metadata (1 update per employee)
      for (const upd of metaUpdates) {
        const { error } = await supabase
          .from("employees")
          .update({ metadata: upd.metadata as unknown as Json })
          .eq("id", upd.employeeId)
          .eq("company_id", companyId);
        if (error) {
          throw new Error("تعذر حفظ التعديلات على بيانات الموظفين. راجع الصلاحيات وحاول مجدداً");
        }
      }

      return {
        moduleId,
        mode,
        inserted: valid.length,
        updated: 0,
        failed: 0,
        errors: [],
      };
    }

    if (moduleId === "contracts") {
      let inserted = 0;
      let updated = 0;
      let skipOptionalContractsTable = false;

      for (const { employee, rows: empRows } of grouped.values()) {
        const meta = asMetaObject(employee.metadata);
        const contractsList = asMetaArray(meta.contracts);
        let latestContract: Record<string, unknown> | null = null;

        for (const item of empRows) {
          const rec = item.record;
          const basicSalary = round2(Number(rec.basic_salary));
          const housingAllowance = round2(Number(rec.housing_allowance ?? 0));
          const transportAllowance = round2(Number(rec.transport_allowance ?? 0));
          const otherAllowances = round2(Number(rec.other_allowances ?? 0));
          const totalSalary = round2(
            basicSalary + housingAllowance + transportAllowance + otherAllowances,
          );
          const qiwaContractNo = (rec.qiwa_contract_no as string | null) ?? null;
          const contractStartDate = String(rec.contract_start_date);
          const contractEndDate = (rec.contract_end_date as string | null) ?? null;
          const probationEndDate = (rec.probation_end_date as string | null) ?? null;
          const contractType = String(rec.contract_type);
          const workType = String(rec.work_type);
          const status = String(rec.status);
          const notes = (rec.notes as string | null) ?? null;

          const baseContractPayload = {
            contractType,
            contractStartDate,
            contractEndDate,
            probationEndDate,
            qiwaContractNo,
            basicSalary,
            housingAllowance,
            transportAllowance,
            otherAllowances,
            totalSalary,
            workType,
            status,
            notes,
            updatedAt: nowIso,
          };

          let matchedIdx = -1;
          if (mode === "upsert") {
            if (qiwaContractNo) {
              const targetQiwa = normalizeMatchText(qiwaContractNo);
              matchedIdx = contractsList.findIndex(
                (c) => normalizeMatchText(c.qiwaContractNo) === targetQiwa,
              );
            }
            if (matchedIdx === -1) {
              for (let i = contractsList.length - 1; i >= 0; i--) {
                if (contractsList[i].status === "active") {
                  matchedIdx = i;
                  break;
                }
              }
            }
          }

          let persistedContract: Record<string, unknown>;
          if (mode === "upsert" && matchedIdx >= 0) {
            const existing = contractsList[matchedIdx];
            persistedContract = {
              ...existing,
              ...baseContractPayload,
              id: typeof existing.id === "string" && existing.id ? existing.id : crypto.randomUUID(),
              createdAt:
                typeof existing.createdAt === "string" && existing.createdAt
                  ? existing.createdAt
                  : nowIso,
            };
            contractsList[matchedIdx] = persistedContract;
            updated += 1;
          } else {
            persistedContract = {
              id: crypto.randomUUID(),
              ...baseContractPayload,
              createdAt: nowIso,
            };
            contractsList.push(persistedContract);
            inserted += 1;
          }

          latestContract = persistedContract;

          // Opportunistic sync to public.employee_contracts (ignoring 42P01/PGRST205)
          if (!skipOptionalContractsTable) {
            try {
              const sqlPayload = {
                company_id: companyId,
                employee_id: employee.id,
                contract_number: qiwaContractNo,
                contract_type: contractType,
                contract_status: status,
                start_date: contractStartDate,
                end_date: contractEndDate,
                probation_end_date: probationEndDate,
                notes,
                updated_at: nowIso,
              };

              if (mode === "upsert") {
                const existingQuery = await untypedClient
                  .from("employee_contracts")
                  .select("id")
                  .eq("company_id", companyId)
                  .eq("employee_id", employee.id)
                  .eq("contract_status", "active")
                  .order("created_at", { ascending: false })
                  .limit(1);

                if (existingQuery.error) {
                  if (isOptionalTableIgnorableError(existingQuery.error)) {
                    skipOptionalContractsTable = true;
                  }
                } else if (Array.isArray(existingQuery.data) && existingQuery.data.length > 0) {
                  const { error: updErr } = await untypedClient
                    .from("employee_contracts")
                    .update(sqlPayload)
                    .eq("id", existingQuery.data[0].id)
                    .eq("company_id", companyId);
                  if (updErr && isOptionalTableIgnorableError(updErr)) {
                    skipOptionalContractsTable = true;
                  }
                } else {
                  const { error: insErr } = await untypedClient
                    .from("employee_contracts")
                    .insert(sqlPayload);
                  if (insErr && isOptionalTableIgnorableError(insErr)) {
                    skipOptionalContractsTable = true;
                  }
                }
              } else {
                const { error: insErr } = await untypedClient
                  .from("employee_contracts")
                  .insert(sqlPayload);
                if (insErr && isOptionalTableIgnorableError(insErr)) {
                  skipOptionalContractsTable = true;
                }
              }
            } catch {
              skipOptionalContractsTable = true;
            }
          }
        }

        if (latestContract) {
          const mergedMeta: Record<string, unknown> = {
            ...meta,
            qiwaContractNo: latestContract.qiwaContractNo ?? meta.qiwaContractNo ?? null,
            workType: latestContract.workType,
            contractStartDate: latestContract.contractStartDate,
            contractEndDate: latestContract.contractEndDate ?? null,
            housingAllowance: latestContract.housingAllowance,
            transportAllowance: latestContract.transportAllowance,
            otherAllowances: latestContract.otherAllowances,
            contractStatus: latestContract.status,
            contracts: contractsList,
          };

          const { error } = await supabase
            .from("employees")
            .update({
              contract_type: String(latestContract.contractType),
              basic_salary: Number(latestContract.basicSalary),
              total_salary: Number(latestContract.totalSalary),
              probation_end_date:
                (latestContract.probationEndDate as string | null) ?? employee.probation_end_date,
              metadata: mergedMeta as unknown as Json,
            })
            .eq("id", employee.id)
            .eq("company_id", companyId);

          if (error) {
            throw new Error("تعذر تحديث بيانات العقود والرواتب للموظفين. راجع الصلاحيات وحاول مجدداً");
          }
        }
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

    if (moduleId === "bank_accounts") {
      let inserted = 0;
      let updated = 0;

      for (const { employee, rows: empRows } of grouped.values()) {
        const meta = asMetaObject(employee.metadata);
        let hadIban = Boolean(employee.iban && employee.iban.trim());
        let finalBankName = employee.bank_name ?? "";
        let finalIban = employee.iban ?? "";

        for (const item of empRows) {
          const rec = item.record;
          finalBankName = String(rec.bank_name);
          finalIban = String(rec.iban);

          if (hadIban) {
            updated += 1;
          } else {
            inserted += 1;
            hadIban = true;
          }

          if (rec.bank_code) meta.bankCode = String(rec.bank_code);
          if (rec.account_holder_name) meta.accountHolderName = String(rec.account_holder_name);
          meta.paymentMethod = String(rec.payment_method);
          if (rec.notes) meta.bankNotes = String(rec.notes);
          meta.bankUpdatedAt = nowIso;
        }

        const { error } = await supabase
          .from("employees")
          .update({
            bank_name: finalBankName,
            iban: finalIban,
            metadata: meta as unknown as Json,
          })
          .eq("id", employee.id)
          .eq("company_id", companyId);

        if (error) {
          throw new Error("تعذر حفظ الحسابات البنكية للموظفين. راجع الصلاحيات وحاول مجدداً");
        }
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

    // moduleId === "dependents"
    let inserted = 0;
    let updated = 0;
    const optionalDepSqlRows: Record<string, unknown>[] = [];
    const depMetaUpdates: Array<{ employeeId: string; metadata: Record<string, unknown> }> = [];

    for (const { employee, rows: empRows } of grouped.values()) {
      const meta = asMetaObject(employee.metadata);
      const dependentsList = asMetaArray(meta.dependents);

      for (const item of empRows) {
        const rec = item.record;
        const fullNameAr = String(rec.full_name_ar);
        const fullNameEn = (rec.full_name_en as string | null) ?? null;
        const relationship = String(rec.relationship);
        const nationalIdOrIqama = (rec.national_id_or_iqama as string | null) ?? null;
        const birthDate = (rec.birth_date as string | null) ?? null;
        const gender = (rec.gender as string | null) ?? null;
        const nationality = (rec.nationality as string | null) ?? null;
        const passportNo = (rec.passport_no as string | null) ?? null;
        const insuranceClass = (rec.insurance_class as string | null) ?? null;
        const notes = (rec.notes as string | null) ?? null;

        let matchedIdx = -1;
        if (mode === "upsert") {
          const targetId = normalizeMatchText(nationalIdOrIqama);
          const targetName = normalizeMatchText(fullNameAr);
          matchedIdx = dependentsList.findIndex((existing) => {
            const existingId = normalizeMatchText(existing.nationalIdOrIqama);
            if (targetId && existingId && targetId === existingId) return true;
            return (
              normalizeMatchText(existing.fullNameAr) === targetName &&
              existing.relationship === relationship
            );
          });
        }

        if (mode === "upsert" && matchedIdx >= 0) {
          const existing = dependentsList[matchedIdx];
          dependentsList[matchedIdx] = {
            ...existing,
            id: typeof existing.id === "string" && existing.id ? existing.id : crypto.randomUUID(),
            fullNameAr,
            fullNameEn: fullNameEn ?? existing.fullNameEn ?? null,
            relationship,
            nationalIdOrIqama: nationalIdOrIqama ?? existing.nationalIdOrIqama ?? null,
            birthDate: birthDate ?? existing.birthDate ?? null,
            gender: gender ?? existing.gender ?? null,
            nationality: nationality ?? existing.nationality ?? null,
            passportNo: passportNo ?? existing.passportNo ?? null,
            insuranceClass: insuranceClass ?? existing.insuranceClass ?? null,
            notes: notes ?? existing.notes ?? null,
            createdAt:
              typeof existing.createdAt === "string" && existing.createdAt
                ? existing.createdAt
                : nowIso,
            updatedAt: nowIso,
          };
          updated += 1;
        } else {
          const id = crypto.randomUUID();
          dependentsList.push({
            id,
            fullNameAr,
            fullNameEn,
            relationship,
            nationalIdOrIqama,
            birthDate,
            gender,
            nationality,
            passportNo,
            insuranceClass,
            notes,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          inserted += 1;

          // Only attempt secondary SQL insert when required SQL columns (birth_date, gender) are present
          if (birthDate && gender) {
            optionalDepSqlRows.push({
              id,
              company_id: companyId,
              employee_id: employee.id,
              full_name_ar: fullNameAr,
              full_name_en: fullNameEn,
              relationship: mapDependentRelationshipForSql(relationship),
              national_id_or_iqama: nationalIdOrIqama,
              birth_date: birthDate,
              gender,
              is_eligible_for_benefits: true,
            });
          }
        }
      }

      meta.dependents = dependentsList;
      meta.dependentsCount = dependentsList.length;
      depMetaUpdates.push({ employeeId: employee.id, metadata: meta });
    }

    // Opportunistic insert into public.employee_dependents (ignoring 42P01/PGRST205)
    if (optionalDepSqlRows.length > 0) {
      try {
        for (let i = 0; i < optionalDepSqlRows.length; i += 200) {
          const chunk = optionalDepSqlRows.slice(i, i + 200);
          const { error } = await untypedClient.from("employee_dependents").insert(chunk);
          if (error) {
            if (isOptionalTableIgnorableError(error)) break;
            break;
          }
        }
      } catch {
        // Optional secondary table unavailable; canonical persistence continues on employees.metadata
      }
    }

    // Always persist dependents list and dependentsCount into employees.metadata
    for (const upd of depMetaUpdates) {
      const { error } = await supabase
        .from("employees")
        .update({ metadata: upd.metadata as unknown as Json })
        .eq("id", upd.employeeId)
        .eq("company_id", companyId);
      if (error) {
        throw new Error("تعذر حفظ بيانات المرافقين للموظفين. راجع الصلاحيات وحاول مجدداً");
      }
    }

    return {
      moduleId,
      mode,
      inserted,
      updated,
      failed: 0,
      errors: [],
    };
  });
