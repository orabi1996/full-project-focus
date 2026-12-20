import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertRole, round2 } from "./guards";

const FINANCE_ROLES = [
  "super_admin",
  "org_admin",
  "hr_manager",
  "payroll_officer",
  "finance_officer",
] as const;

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

async function findBatchClaimsFallback(supabase: any, batchId: string) {
  const { data: byReportNo, error: reportErr } = await supabase
    .from("expense_claims")
    .select("id, employee_id, amount, status, claim_no, report_no")
    .eq("report_no", batchId);
  if (reportErr) throw new Error(reportErr.message);
  if (byReportNo && byReportNo.length > 0) return byReportNo;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(batchId);
  if (!isUuid) return [];

  const { data: byId, error: idErr } = await supabase
    .from("expense_claims")
    .select("id, employee_id, amount, status, claim_no, report_no")
    .eq("id", batchId);
  if (idErr) throw new Error(idErr.message);
  return byId || [];
}

/**
 * Server function to prepare a reimbursement batch atomically
 */
export const prepareReimbursementBatchServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: {
    periodKey: string;
    claimIds: string[];
    paymentMethod?: "direct_bank_transfer" | "payroll" | "cash";
    bankAccountId?: string;
    notes?: string;
    idempotencyKey?: string;
  }) => {
    if (!input?.periodKey) throw new Error("فترة الصرف مطلوبة");
    if (!input?.claimIds?.length) throw new Error("اختر مطالبة واحدة على الأقل لإدراجها في الدفعة");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...FINANCE_ROLES]);

    const { data: result, error } = await supabase.rpc("prepare_reimbursement_batch_atomic", {
      p_period_key: data.periodKey,
      p_claim_ids: data.claimIds,
      p_payment_method: data.paymentMethod || "direct_bank_transfer",
      p_bank_account_id: data.bankAccountId || null,
      p_notes: data.notes || null,
      p_idempotency_key: data.idempotencyKey || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`فشل تجهيز دفعة الصرف: ${error.message}`);
      }

      const { data: claims, error: claimsErr } = await supabase
        .from("expense_claims")
        .select("id, employee_id, amount, status")
        .in("id", data.claimIds);
      if (claimsErr) throw new Error(`فشل قراءة المطالبات: ${claimsErr.message}`);

      const eligible = (claims ?? []).filter((c: any) => c.status === "approved");
      if (!eligible.length) {
        throw new Error("لا توجد مطالبات معتمدة وجاهزة للصرف ضمن الاختيارات");
      }

      const batchNumber = `REIMB-${data.periodKey}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const { error: updErr } = await supabase
        .from("expense_claims")
        .update({
          report_no: batchNumber,
          decision_note: data.notes || null,
        })
        .in("id", eligible.map((c: any) => c.id));
      if (updErr) throw new Error(`فشل تجهيز دفعة الصرف: ${updErr.message}`);

      const totalAmount = round2(
        eligible.reduce((sum: number, c: any) => sum + Number(c.amount ?? 0), 0),
      );
      const distinctEmployees = new Set(eligible.map((c: any) => c.employee_id).filter(Boolean));
      return {
        ok: true,
        batch_id: batchNumber,
        batch_number: batchNumber,
        total_amount: totalAmount,
        total_claims_count: eligible.length,
        total_employees_count: distinctEmployees.size,
      };
    }
    return result;
  });

/**
 * Server function to confirm reimbursement payment atomically
 */
export const confirmReimbursementPaymentServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { batchId: string; bankReference: string; notes?: string }) => {
    if (!input?.batchId) throw new Error("معرف دفعة الصرف مطلوب");
    if (!input?.bankReference) throw new Error("الرقم المرجعي البنكي مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "finance_officer",
    ]);

    const { data: result, error } = await supabase.rpc("confirm_reimbursement_payment_atomic", {
      p_batch_id: data.batchId,
      p_bank_reference: data.bankReference,
      p_notes: data.notes || null,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`فشل تأكيد سداد دفعة المصروفات: ${error.message}`);
      }

      const claims = await findBatchClaimsFallback(supabase, data.batchId);
      if (!claims.length) throw new Error("دفعة الصرف غير موجودة");

      const totalPaid = round2(
        claims.reduce((sum: number, c: any) => sum + Number(c.amount ?? 0), 0),
      );
      const noteText = [
        `مرجع الصرف البنكي: ${data.bankReference}`,
        data.notes || null,
      ]
        .filter(Boolean)
        .join(" - ");

      const { error: updErr } = await supabase
        .from("expense_claims")
        .update({
          status: "reimbursed",
          decided_at: new Date().toISOString(),
          decision_note: noteText,
        })
        .in("id", claims.map((c: any) => c.id));
      if (updErr) throw new Error(`فشل تأكيد سداد دفعة المصروفات: ${updErr.message}`);

      return {
        ok: true,
        batch_id: data.batchId,
        payment_status: "confirmed_paid",
        bank_reference: data.bankReference,
        journal_id: null,
        total_paid: totalPaid,
      };
    }
    return result;
  });

/**
 * Server function to reverse a reimbursement batch atomically
 */
export const reverseReimbursementBatchServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { batchId: string; reason: string }) => {
    if (!input?.batchId) throw new Error("معرف دفعة الصرف مطلوب");
    if (!input?.reason) throw new Error("سبب إلغاء أو عكس الدفعة مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "finance_officer",
    ]);

    const { data: result, error } = await supabase.rpc("reverse_reimbursement_batch_atomic", {
      p_batch_id: data.batchId,
      p_reason: data.reason,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`فشل عكس دفعة المصروفات: ${error.message}`);
      }

      const claims = await findBatchClaimsFallback(supabase, data.batchId);
      if (!claims.length) throw new Error("دفعة الصرف غير موجودة");

      const { error: updErr } = await supabase
        .from("expense_claims")
        .update({
          status: "approved",
          report_no: null,
          decision_note: `تم عكس الدفعة: ${data.reason}`,
        })
        .in("id", claims.map((c: any) => c.id));
      if (updErr) throw new Error(`فشل عكس دفعة المصروفات: ${updErr.message}`);

      return { ok: true, batch_id: data.batchId, status: "reversed" };
    }
    return result;
  });

/**
 * Server function to transfer reimbursement to payroll atomically
 */
export const transferReimbursementToPayrollServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { batchId: string; payrollRunId: string }) => {
    if (!input?.batchId) throw new Error("معرف دفعة الصرف مطلوب");
    if (!input?.payrollRunId) throw new Error("معرف مسير الرواتب مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [
      "super_admin",
      "org_admin",
      "payroll_officer",
      "finance_officer",
    ]);

    const { data: result, error } = await supabase.rpc("transfer_reimbursement_to_payroll_atomic", {
      p_batch_id: data.batchId,
      p_payroll_run_id: data.payrollRunId,
    });

    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`فشل ترحيل التعويضات لمسير الرواتب: ${error.message}`);
      }

      const { data: run, error: runErr } = await supabase
        .from("payroll_runs")
        .select("id, status")
        .eq("id", data.payrollRunId)
        .maybeSingle();
      if (runErr) throw new Error(`تعذر قراءة مسير الرواتب: ${runErr.message}`);
      if (!run) throw new Error("مسير الرواتب المحدد غير موجود");
      if (run.status === "paid") {
        throw new Error("لا يمكن ترحيل تعويضات لمسير رواتب تم صرفه بالفعل وإغلاقه");
      }

      const claims = await findBatchClaimsFallback(supabase, data.batchId);
      if (!claims.length) throw new Error("دفعة المصروفات غير موجودة");

      for (const claim of claims) {
        if (claim.employee_id) {
          const { data: detail, error: detReadErr } = await supabase
            .from("payroll_details")
            .select("id, bonus_amount, gross_salary, net_salary")
            .eq("payroll_run_id", data.payrollRunId)
            .eq("employee_id", claim.employee_id)
            .maybeSingle();
          if (detReadErr) throw new Error(`تعذر قراءة تفاصيل مسير الرواتب: ${detReadErr.message}`);

          if (detail?.id) {
            const claimAmt = round2(Number(claim.amount ?? 0));
            const { error: detUpdErr } = await supabase
              .from("payroll_details")
              .update({
                bonus_amount: round2(Number(detail.bonus_amount ?? 0) + claimAmt),
                gross_salary: round2(Number(detail.gross_salary ?? 0) + claimAmt),
                net_salary: round2(Number(detail.net_salary ?? 0) + claimAmt),
              })
              .eq("id", detail.id);
            if (detUpdErr) throw new Error(`فشل تحديث تفاصيل مسير الرواتب: ${detUpdErr.message}`);
          }
        }
      }

      const { error: claimUpdErr } = await supabase
        .from("expense_claims")
        .update({
          status: "reimbursed",
          decided_at: new Date().toISOString(),
          decision_note: `تم الترحيل لمسير الرواتب: ${data.payrollRunId}`,
        })
        .in("id", claims.map((c: any) => c.id));
      if (claimUpdErr) throw new Error(`فشل تحديث حالة المطالبات: ${claimUpdErr.message}`);

      return {
        ok: true,
        batch_id: data.batchId,
        payroll_run_id: data.payrollRunId,
        transferred_count: claims.length,
      };
    }
    return result;
  });
