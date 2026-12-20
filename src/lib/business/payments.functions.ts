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

/** Payment sheet for a payroll run + the company accounts money is sent from. */
export const listRunPaymentsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { runId: string }) => {
    if (!input?.runId) throw new Error("معرّف المسيّر مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...FINANCE_ROLES]);

    const [paymentsRes, accountsRes, runRes] = await Promise.all([
      supabase
        .from("payroll_payments")
        .select(
          "id, employee_id, net_amount, iban, bank_name, status, batch_no, reference, sent_at, paid_at, failure_reason, employees(full_name, employee_no)",
        )
        .eq("payroll_run_id", data.runId)
        .order("created_at"),
      supabase
        .from("company_bank_accounts")
        .select("id, bank_name, account_name, iban, currency, current_balance, is_primary")
        .order("is_primary", { ascending: false }),
      supabase
        .from("payroll_runs")
        .select("id, status, period_year, period_month, total_net_salary")
        .eq("id", data.runId)
        .maybeSingle(),
    ]);

    if (paymentsRes.error) throw new Error(`تعذر قراءة الدفعات: ${paymentsRes.error.message}`);

    return {
      run: runRes.data ?? null,
      accounts: (accountsRes.data ?? []).map((a: any) => ({
        id: a.id,
        bankName: a.bank_name,
        accountName: a.account_name,
        iban: a.iban,
        currency: a.currency,
        balance: Number(a.current_balance ?? 0),
        isPrimary: a.is_primary,
      })),
      payments: (paymentsRes.data ?? []).map((p: any) => ({
        id: p.id,
        employeeId: p.employee_id,
        employeeName: p.employees?.full_name ?? "—",
        employeeNo: p.employees?.employee_no ?? "—",
        netAmount: Number(p.net_amount ?? 0),
        iban: p.iban,
        bankName: p.bank_name,
        status: p.status,
        batchNo: p.batch_no,
        reference: p.reference,
        sentAt: p.sent_at,
        paidAt: p.paid_at,
        failureReason: p.failure_reason,
      })),
    };
  });

/** Builds (or refreshes) the pending payment sheet from the run's net salaries. */
export const prepareRunPaymentsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { runId: string }) => {
    if (!input?.runId) throw new Error("معرّف المسيّر مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...FINANCE_ROLES]);

    const { data: result, error } = await supabase.rpc("prepare_payroll_payments_atomic", {
      p_run_id: data.runId,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر تجهيز الدفعات: ${error.message}`);
      }

      const { data: run, error: runErr } = await supabase
        .from("payroll_runs")
        .select("id, status")
        .eq("id", data.runId)
        .maybeSingle();
      if (runErr) throw new Error(`تعذر قراءة المسيّر: ${runErr.message}`);
      if (!run) throw new Error("المسيّر غير موجود");
      if (!["locked", "confirmed_locked"].includes(run.status)) {
        throw new Error("اعتمد واقفل المسيّر قبل تجهيز دفعاته");
      }

      const [{ data: details, error: detErr }, { data: existingPayments, error: payReadErr }] = await Promise.all([
        supabase
          .from("payroll_details")
          .select("employee_id, net_salary, employees(iban, bank_name)")
          .eq("payroll_run_id", data.runId),
        supabase
          .from("payroll_payments")
          .select("employee_id, status")
          .eq("payroll_run_id", data.runId),
      ]);
      if (detErr) throw new Error(`تعذر قراءة تفاصيل المسيّر: ${detErr.message}`);
      if (payReadErr) throw new Error(`تعذر قراءة الدفعات الحالية: ${payReadErr.message}`);

      const paidEmployeeIds = new Set(
        (existingPayments ?? []).filter((p: any) => p.status === "paid").map((p: any) => p.employee_id),
      );
      const rowsToUpsert = (details ?? [])
        .filter((d: any) => Number(d.net_salary ?? 0) > 0 && !paidEmployeeIds.has(d.employee_id))
        .map((d: any) => ({
          payroll_run_id: data.runId,
          employee_id: d.employee_id,
          net_amount: round2(Number(d.net_salary ?? 0)),
          iban: d.employees?.iban ?? null,
          bank_name: d.employees?.bank_name ?? null,
          status: "pending",
        }));

      if (rowsToUpsert.length > 0) {
        const { error: upsertErr } = await supabase
          .from("payroll_payments")
          .upsert(rowsToUpsert, { onConflict: "payroll_run_id,employee_id" });
        if (upsertErr) throw new Error(`تعذر تجهيز الدفعات: ${upsertErr.message}`);
      }

      const { data: unpaidPayments, error: summaryErr } = await supabase
        .from("payroll_payments")
        .select("net_amount, iban, status")
        .eq("payroll_run_id", data.runId)
        .neq("status", "paid");
      if (summaryErr) throw new Error(`تعذر قراءة ملخص الدفعات: ${summaryErr.message}`);

      const rows = unpaidPayments ?? [];
      return {
        prepared: rows.length,
        missingIban: rows.filter((p: any) => !String(p.iban ?? "").trim()).length,
        totalNet: round2(rows.reduce((sum: number, p: any) => sum + Number(p.net_amount ?? 0), 0)),
      };
    }
    return result;
  });

/** Records a transfer completed outside this application; it does not contact a bank. */
export const disburseRunPaymentsServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (input: {
      runId: string;
      bankAccountId: string;
      bankReference: string;
      confirmed: boolean;
    }) => {
      if (!input?.runId || !input?.bankAccountId) throw new Error("اختر المسيّر وحساب المنشأة");
      if (
        input.confirmed !== true ||
        !input.bankReference?.trim() ||
        input.bankReference.trim().length > 120
      ) {
        throw new Error(
          "أكّد تنفيذ جميع دفعات المسيّر خارج النظام وأدخل مرجع البنك (حتى 120 حرفًا)",
        );
      }
      return { ...input, bankReference: input.bankReference.trim() };
    },
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, ["super_admin", "org_admin", "finance_officer"]);
    const { data: result, error } = await supabase.rpc("confirm_payroll_payment_atomic", {
      p_run_id: data.runId,
      p_account_id: data.bankAccountId,
      p_bank_reference: data.bankReference,
    });
    if (error) {
      if (!isMissingRpcOrTableError(error)) {
        throw new Error(`تعذر تسجيل تأكيد التحويل: ${error.message}`);
      }

      const { data: run, error: runErr } = await supabase
        .from("payroll_runs")
        .select("id, status, total_net_salary, currency")
        .eq("id", data.runId)
        .maybeSingle();
      if (runErr) throw new Error(`تعذر قراءة المسيّر: ${runErr.message}`);
      if (!run) throw new Error("المسيّر غير موجود");

      if (run.status === "paid") {
        return {
          alreadyConfirmed: true,
          paid: 0,
          failed: 0,
          totalPaid: 0,
          batchNo: data.bankReference,
          runClosed: true,
        };
      }
      if (!["locked", "confirmed_locked"].includes(run.status)) {
        throw new Error("المسيّر غير مقفل");
      }

      const [accountRes, detailsRes, paymentsRes, allocRes] = await Promise.all([
        supabase
          .from("company_bank_accounts")
          .select("id, currency, current_balance")
          .eq("id", data.bankAccountId)
          .maybeSingle(),
        supabase
          .from("payroll_details")
          .select("employee_id, net_salary, loan_deduction")
          .eq("payroll_run_id", data.runId),
        supabase
          .from("payroll_payments")
          .select("id, employee_id, net_amount, iban, status")
          .eq("payroll_run_id", data.runId),
        supabase
          .from("payroll_loan_allocations")
          .select("loan_id, employee_id, amount, recovered_at")
          .eq("payroll_run_id", data.runId),
      ]);

      if (accountRes.error) throw new Error(`تعذر قراءة الحساب البنكي: ${accountRes.error.message}`);
      if (!accountRes.data) throw new Error("الحساب غير موجود أو غير مصرح به");
      if (detailsRes.error) throw new Error(`تعذر قراءة تفاصيل المسيّر: ${detailsRes.error.message}`);
      if (paymentsRes.error) throw new Error(`تعذر قراءة الدفعات: ${paymentsRes.error.message}`);
      if (allocRes.error && !isMissingRpcOrTableError(allocRes.error)) {
        throw new Error(`تعذر قراءة توزيع السلف: ${allocRes.error.message}`);
      }

      const account = accountRes.data;
      if (run.currency && account.currency && account.currency !== run.currency) {
        throw new Error("عملة الحساب غير مطابقة للمسيّر");
      }

      const details = (detailsRes.data ?? []).filter((d: any) => Number(d.net_salary ?? 0) > 0);
      const payments = paymentsRes.data ?? [];
      const paymentsByEmp = new Map<string, any>(payments.map((p: any) => [p.employee_id, p]));
      const detailsByEmp = new Map<string, any>(details.map((d: any) => [d.employee_id, d]));

      const missingOrInvalid =
        details.some((d: any) => {
          const p = paymentsByEmp.get(d.employee_id);
          return !p || round2(Number(p.net_amount ?? 0)) !== round2(Number(d.net_salary ?? 0));
        }) ||
        payments.some((p: any) => {
          const d = detailsByEmp.get(p.employee_id);
          return (
            p.status === "paid" ||
            !String(p.iban ?? "").trim() ||
            !d ||
            round2(Number(d.net_salary ?? 0)) !== round2(Number(p.net_amount ?? 0))
          );
        });
      if (missingOrInvalid) {
        throw new Error("راجع اكتمال دفعات المسيّر وبيانات الآيبان قبل التأكيد");
      }

      const totalAmount = round2(
        payments.reduce((sum: number, p: any) => sum + Number(p.net_amount ?? 0), 0),
      );
      if (payments.length === 0 || totalAmount !== round2(Number(run.total_net_salary ?? 0))) {
        throw new Error("مجموع الدفعات غير مطابق للمسيّر");
      }
      if (Number(account.current_balance ?? 0) < totalAmount) {
        throw new Error("الرصيد الدفتري لا يغطي التحويل");
      }

      const nowIso = new Date().toISOString();
      const allocations = allocRes.error ? [] : (allocRes.data ?? []);
      for (const alloc of allocations) {
        if (alloc.recovered_at) throw new Error("القسط مسترد بالفعل");
        const { data: loan, error: loanReadErr } = await supabase
          .from("loans")
          .select("id, employee_id, status, remaining_balance, paid_installments, installments_paid")
          .eq("id", alloc.loan_id)
          .maybeSingle();
        if (loanReadErr) throw new Error(`تعذر قراءة السلفة: ${loanReadErr.message}`);
        const allocAmount = round2(Number(alloc.amount ?? 0));
        if (
          !loan ||
          loan.employee_id !== alloc.employee_id ||
          loan.status !== "active" ||
          Number(loan.remaining_balance ?? 0) < allocAmount
        ) {
          throw new Error("تغير رصيد السلفة؛ راجع الأقساط قبل تأكيد التحويل");
        }
        const nextRemaining = round2(Math.max(0, Number(loan.remaining_balance) - allocAmount));
        const { error: loanUpdErr } = await supabase
          .from("loans")
          .update({
            remaining_balance: nextRemaining,
            outstanding_amount: nextRemaining,
            paid_installments: Number(loan.paid_installments ?? 0) + 1,
            installments_paid: Number(loan.installments_paid ?? 0) + 1,
            status: nextRemaining <= 0 ? "closed" : loan.status,
          })
          .eq("id", loan.id);
        if (loanUpdErr) throw new Error(`تعذر تحديث السلفة: ${loanUpdErr.message}`);

        const { error: allocUpdErr } = await supabase
          .from("payroll_loan_allocations")
          .update({ recovered_at: nowIso })
          .eq("payroll_run_id", data.runId)
          .eq("loan_id", loan.id);
        if (allocUpdErr) throw new Error(`تعذر تحديث توزيع السلفة: ${allocUpdErr.message}`);
      }

      const remainingBalance = round2(Number(account.current_balance) - totalAmount);
      const { error: bankUpdErr } = await supabase
        .from("company_bank_accounts")
        .update({ current_balance: remainingBalance })
        .eq("id", data.bankAccountId);
      if (bankUpdErr) throw new Error(`تعذر تحديث رصيد الحساب البنكي: ${bankUpdErr.message}`);

      const { error: payUpdErr } = await supabase
        .from("payroll_payments")
        .update({
          status: "paid",
          bank_account_id: data.bankAccountId,
          batch_no: data.bankReference,
          reference: data.bankReference,
          paid_at: nowIso,
          failure_reason: null,
        })
        .eq("payroll_run_id", data.runId);
      if (payUpdErr) throw new Error(`تعذر تحديث الدفعات: ${payUpdErr.message}`);

      const { error: runUpdErr } = await supabase
        .from("payroll_runs")
        .update({ status: "paid", paid_at: nowIso })
        .eq("id", data.runId);
      if (runUpdErr) throw new Error(`تعذر تحديث حالة المسيّر: ${runUpdErr.message}`);

      return {
        alreadyConfirmed: false,
        paid: payments.length,
        failed: 0,
        totalPaid: totalAmount,
        remainingBalance,
        batchNo: data.bankReference,
        runClosed: true,
      };
    }
    return result;
  });

/** Settlement notifications (net, loan recovery, bank reference) for the signed-in user. */
export const listPayrollNotificationsServer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase as any;
    const { data, error } = await supabase
      .from("notifications_inbox")
      .select("id, title_ar, message_ar, body_ar, type, is_read, created_at, link_path")
      .eq("recipient_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(`تعذر قراءة الإشعارات: ${error.message}`);
    return (data ?? []).map((n: any) => ({
      id: n.id,
      title: n.title_ar,
      message: n.message_ar ?? n.body_ar ?? "",
      type: n.type,
      isRead: !!n.is_read,
      createdAt: n.created_at,
      linkPath: n.link_path,
    }));
  });

/** Marks one notification (or all) as read. */
export const markNotificationReadServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { id?: string; all?: boolean }) => input ?? {})
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    let query = supabase
      .from("notifications_inbox")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("recipient_id", context.userId);
    if (!data.all && data.id) query = query.eq("id", data.id);
    const { error } = await query;
    if (error) throw new Error(`تعذر تحديث الإشعار: ${error.message}`);
    return { ok: true };
  });

/** Bank transfer instruction file (WPS/SARIE style) for a payroll run. */
export const getBankTransferFileServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { runId: string }) => {
    if (!input?.runId) throw new Error("معرّف المسيّر مطلوب");
    return input;
  })
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as any;
    await assertRole(supabase, context.userId, [...FINANCE_ROLES]);

    const [{ data: payments, error }, { data: account }] = await Promise.all([
      supabase
        .from("payroll_payments")
        .select(
          "net_amount, iban, bank_name, status, batch_no, reference, paid_at, employees(full_name, employee_no)",
        )
        .eq("payroll_run_id", data.runId),
      supabase
        .from("company_bank_accounts")
        .select("bank_name, account_name, iban, current_balance")
        .eq("is_primary", true)
        .maybeSingle(),
    ]);
    if (error) throw new Error(`تعذر قراءة الدفعات: ${error.message}`);

    const rows = (payments ?? []).map((p: any) => ({
      employeeNo: p.employees?.employee_no ?? "—",
      employeeName: p.employees?.full_name ?? "—",
      iban: p.iban ?? "",
      bankName: p.bank_name ?? "",
      amount: round2(Number(p.net_amount ?? 0)),
      status: p.status,
      reference: p.reference ?? "",
      batchNo: p.batch_no ?? "",
      paidAt: p.paid_at,
    }));

    return {
      debitAccount: account ?? null,
      rows,
      total: round2(rows.reduce((sum: number, r: any) => sum + r.amount, 0)),
      batchNo: rows.find((r: any) => r.batchNo)?.batchNo ?? null,
    };
  });
