import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import { supabase } from "../../integrations/supabase/client";
import { queryKeys } from "../../lib/query/query-keys";
import { IMPORT_COLUMNS } from "../../lib/business/employee-import-rules";
import {
  ANDALUS_REALISTIC_EMP_PREFIX,
  ANDALUS_REALISTIC_SEED_BATCH_ID,
  ANDALUS_SCHOOL_TARGET_PROFILE,
  generateRealisticAndalusEmployees,
  toExcelImportRow,
  toSupabaseEmployeeInsertRow,
} from "../../lib/business/andalus-realistic-seed";
import {
  loadBasicDataSetupState,
  saveBasicDataSetupState,
} from "../../lib/domains/setup/basic-data-setup-store";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(v: string | null | undefined): v is string {
  return Boolean(v && UUID_REGEX.test(v));
}

// Strict FK-safe order of operational child tables that reference `employees` or `company_id`
const EMPLOYEE_CHILD_TABLES_BY_EMP_ID: readonly string[] = [
  "loans",
  "settlements",
  "payroll_details",
  "expense_claims",
  "evaluation_records",
  "leave_balances",
  "attendance_records",
  "overtime_records",
  "requests",
  "employee_documents",
  "hardware_assets",
  "onboarding_tasks",
  "onboarding_cases",
  "probation_reviews",
  "employee_movements",
  "employee_er_cases",
  "learning_enrollments",
  "talent_profiles",
  "schedule_assignments",
  "punches",
];

const COMPANY_OPERATIONAL_TABLES: readonly string[] = [
  "loans",
  "settlements",
  "payroll_details",
  "payroll_runs",
  "expense_claims",
  "evaluation_records",
  "leave_balances",
  "attendance_records",
  "overtime_records",
  "requests",
  "employee_documents",
];

export interface AndalusSchoolSetupCardProps {
  /** When true (e.g. inside /employees), auto-hides once company is «مدارس الأندلس» with exactly 500 clean employees. */
  autoHideWhenComplete?: boolean;
}

export const AndalusSchoolSetupCard: React.FC<AndalusSchoolSetupCardProps> = ({
  autoHideWhenComplete = false,
}) => {
  const {
    company,
    employees = [],
    orgUnits = [],
    subsidiaries = [],
    workLocations = [],
    currentRole = "super_admin",
    updateCompany,
    refreshCoreData,
  } = useApp();
  const queryClient = useQueryClient();

  const canManage =
    canManageModule(currentRole, "employees") || canManageModule(currentRole, "data_update");
  const [busyAction, setBusyAction] = useState<
    "replace_500" | "rename" | "export" | "cleanup" | null
  >(null);
  const [progressText, setProgressText] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);

  const alreadyRenamed =
    company?.legalNameAr?.trim() === ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr;
  const totalEmployees = employees.length;
  const seededCount = useMemo(
    () =>
      employees.filter((e) => (e.employeeNo || "").startsWith(ANDALUS_REALISTIC_EMP_PREFIX))
        .length,
    [employees],
  );
  const isExactlyReady = alreadyRenamed && totalEmployees === 500 && seededCount === 500;

  if (!canManage) return null;
  if (autoHideWhenComplete && isExactlyReady) return null;

  const executeRenameToAlAndalus = async (): Promise<boolean> => {
    const updatedProfile = {
      ...company,
      legalNameAr: ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr,
      legalNameEn: ANDALUS_SCHOOL_TARGET_PROFILE.legalNameEn,
      code: company.code || ANDALUS_SCHOOL_TARGET_PROFILE.code,
      industry: company.industry || ANDALUS_SCHOOL_TARGET_PROFILE.industry,
    };

    const ok = await updateCompany(updatedProfile);
    if (!ok) {
      toast.error("تعذر تحديث اسم المدرسة في قاعدة البيانات");
      return false;
    }

    const tenantKey = company.id || "default";
    const setupState = loadBasicDataSetupState(
      tenantKey,
      ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr,
      company.crNumber,
    );
    const updatedSponsors = setupState.sponsors.map((sp, idx) =>
      idx === 0 || sp.nameAr.includes("الثقافة")
        ? {
            ...sp,
            nameAr: ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr,
            nameEn: ANDALUS_SCHOOL_TARGET_PROFILE.legalNameEn,
          }
        : sp,
    );
    saveBasicDataSetupState(tenantKey, {
      ...setupState,
      sponsors: updatedSponsors,
    });
    return true;
  };

  /**
   * Clean-replaces ALL existing employees & their operational history (loans, leaves,
   * attendance, requests, payroll details) in `company.id` with EXACTLY 500 clean,
   * ultra-realistic employees for «مدارس الأندلس».
   */
  const executeResetAndSeedExact500 = async (): Promise<{
    deletedOld: number;
    insertedNew: number;
    finalTotal: number;
  }> => {
    const companyId = company?.id;
    if (!isUuid(companyId)) {
      throw new Error("تعذر تحديد معرف المنشأة الحية. يرجى تسجيل الدخول بحساب المدير أولاً.");
    }

    // 1. Collect ALL existing employee IDs for this company (paginated)
    setProgressText("1/5 جاري حصر جميع سجلات الموظفين الحاليين...");
    setProgressPct(8);
    const existingEmployeeIds: string[] = [];
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase
        .from("employees")
        .select("id")
        .eq("company_id", companyId)
        .range(start, start + 999);
      if (error) throw new Error(`تعذر قراءة الموظفين الحاليين: ${error.message}`);
      const rows = data ?? [];
      for (const r of rows) {
        if (r.id) existingEmployeeIds.push(String(r.id));
      }
      if (rows.length < 1000) break;
    }

    // 2. Clear manager foreign-key pointers on org tables & self-references on employees
    setProgressText("2/5 جاري فك الارتباطات الإدارية وتنظيف السلف والإجازات والطلبات القديمة...");
    setProgressPct(18);
    await Promise.allSettled([
      (supabase as any)
        .from("departments")
        .update({ manager_employee_id: null })
        .eq("company_id", companyId),
      (supabase as any)
        .from("subsidiaries")
        .update({ manager_employee_id: null })
        .eq("company_id", companyId),
      (supabase as any)
        .from("cost_centers")
        .update({ manager_employee_id: null })
        .eq("company_id", companyId),
      (supabase as any)
        .from("employees")
        .update({ manager_id: null })
        .eq("company_id", companyId),
    ]);

    // Clear request_timeline before requests (best-effort)
    try {
      const { data: reqRows } = await (supabase as any)
        .from("requests")
        .select("id")
        .eq("company_id", companyId)
        .limit(5000);
      const reqIds = (reqRows ?? []).map((r: any) => r.id).filter(Boolean);
      for (let i = 0; i < reqIds.length; i += 100) {
        await (supabase as any)
          .from("request_timeline")
          .delete()
          .in("request_id", reqIds.slice(i, i + 100));
      }
    } catch {
      // ignore if table absent or empty
    }

    // Delete company-scoped operational tables (best-effort)
    for (const table of COMPANY_OPERATIONAL_TABLES) {
      try {
        await (supabase as any).from(table).delete().eq("company_id", companyId);
      } catch {
        // ignore missing tables
      }
    }

    // Delete employee_id-scoped child records in chunks of 100
    if (existingEmployeeIds.length > 0) {
      for (const table of EMPLOYEE_CHILD_TABLES_BY_EMP_ID) {
        for (let i = 0; i < existingEmployeeIds.length; i += 100) {
          const idChunk = existingEmployeeIds.slice(i, i + 100);
          try {
            await (supabase as any).from(table).delete().in("employee_id", idChunk);
          } catch {
            // ignore missing tables / columns
          }
        }
      }
    }

    // 3. Delete ALL old employee records in chunks of 100
    setProgressText(`3/5 جاري حذف السجلات القديمة (${existingEmployeeIds.length} موظف)...`);
    setProgressPct(35);
    let deletedOld = 0;
    for (let i = 0; i < existingEmployeeIds.length; i += 100) {
      const idChunk = existingEmployeeIds.slice(i, i + 100);
      const { error } = await supabase
        .from("employees")
        .delete()
        .eq("company_id", companyId)
        .in("id", idChunk);

      if (error) {
        // Fallback row-by-row inside chunk so a single protected row never blocks the rest
        for (const singleId of idChunk) {
          const { error: singleErr } = await supabase
            .from("employees")
            .delete()
            .eq("company_id", companyId)
            .eq("id", singleId);
          if (!singleErr) deletedOld += 1;
        }
      } else {
        deletedOld += idChunk.length;
      }
      const delPct =
        existingEmployeeIds.length > 0
          ? 35 + Math.round((deletedOld / existingEmployeeIds.length) * 18)
          : 53;
      setProgressPct(Math.min(53, delPct));
    }

    // Verify remaining count so final total is EXACTLY 500
    const { data: remainingRows } = await supabase
      .from("employees")
      .select("id, employee_no, national_id_or_iqama")
      .eq("company_id", companyId);
    const remaining = remainingRows ?? [];
    const remainingNos = new Set(remaining.map((r) => String(r.employee_no || "")));
    const remainingIds = new Set(remaining.map((r) => String(r.national_id_or_iqama || "")));
    const neededCount = Math.max(0, 500 - remaining.length);

    // 4. Generate & insert EXACTLY `neededCount` clean realistic employees
    setProgressText(
      `4/5 جاري إدراج ${neededCount} موظفاً واقعياً نظيفاً (صفر سلف / صفر إجازات)...`,
    );
    setProgressPct(56);

    const { data: authUserRes } = await supabase.auth
      .getUser()
      .catch(() => ({ data: { user: null } }));
    const createdBy = isUuid(authUserRes?.user?.id) ? authUserRes.user.id : null;

    const validDepts = orgUnits.filter((u) => isUuid(u.id)).map((u) => u.id);
    const validSubs = subsidiaries.filter((s) => isUuid(s.id)).map((s) => s.id);
    const validLocs = workLocations.filter((l) => isUuid(l.id)).map((l) => l.id);

    const generated = generateRealisticAndalusEmployees(500)
      .filter((e) => !remainingNos.has(e.employeeNo) && !remainingIds.has(e.nationalIdOrIqama))
      .slice(0, neededCount);

    const insertRows = generated.map((emp, idx) =>
      toSupabaseEmployeeInsertRow(emp, companyId, {
        departmentId: validDepts.length ? validDepts[idx % validDepts.length] : null,
        subsidiaryId: validSubs.length ? validSubs[idx % validSubs.length] : null,
        workLocationId: validLocs.length ? validLocs[idx % validLocs.length] : null,
        createdBy,
      }),
    );

    const chunkSize = 50;
    let insertedNew = 0;
    for (let i = 0; i < insertRows.length; i += chunkSize) {
      const chunk = insertRows.slice(i, i + chunkSize);
      const { error } = await supabase.from("employees").insert(chunk as any);
      if (error) {
        throw new Error(
          `تعذر إدراج الدفعة (${i + 1}-${i + chunk.length}): ${error.message}`,
        );
      }
      insertedNew += chunk.length;
      const pct = Math.min(95, 56 + Math.round((insertedNew / Math.max(1, insertRows.length)) * 39));
      setProgressPct(pct);
      setProgressText(
        `4/5 تم إدراج ${insertedNew} من أصل ${insertRows.length} موظفاً نظيفاً (صفر سلف / صفر إجازات)...`,
      );
    }

    // 5. Clear stale localStorage demo lists & refresh all queries
    setProgressText("5/5 جاري تحديث شاشات النظام والعدادات...");
    setProgressPct(98);
    try {
      window.localStorage.removeItem("madarx_demo_employees_v1");
      window.localStorage.removeItem("madarx_employee_extended_fields_v1");
    } catch {
      // ignore storage errors
    }

    await queryClient.invalidateQueries();
    await refreshCoreData();

    const finalTotal = remaining.length + insertedNew;
    setProgressPct(100);
    setProgressText(
      `تم بنجاح: المنشأة «مدارس الأندلس» · إجمالي الموظفين الآن ${finalTotal} موظفاً نظيفاً (صفر سلف، صفر إجازات، صفر حركات).`,
    );
    return { deletedOld, insertedNew, finalTotal };
  };

  const handleReplaceWithExact500 = async () => {
    setBusyAction("replace_500");
    try {
      setProgressText("جاري تغيير اسم المدرسة إلى «مدارس الأندلس»...");
      setProgressPct(4);
      const renamed = await executeRenameToAlAndalus();
      if (!renamed) return;

      const { deletedOld, insertedNew, finalTotal } = await executeResetAndSeedExact500();
      toast.success(
        `تم تحديث المدرسة إلى «مدارس الأندلس»، وحذف ${deletedOld} سجل قديم، وتثبيت ${insertedNew} موظفاً نظيفاً (الإجمالي الآن: ${finalTotal} بصفر سلف وإجازات)`,
      );
    } catch (err: any) {
      setProgressText("");
      setProgressPct(0);
      toast.error(err?.message || "تعذر تنفيذ التصفير وإدراج الـ 500 موظف");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenameOnly = async () => {
    setBusyAction("rename");
    setProgressText("جاري تحديث اسم المدرسة إلى «مدارس الأندلس»...");
    setProgressPct(45);
    try {
      const ok = await executeRenameToAlAndalus();
      if (ok) {
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
          queryClient.invalidateQueries({ queryKey: queryKeys.organization.all }),
        ]);
        await refreshCoreData();
        setProgressPct(100);
        setProgressText("تم تغيير اسم المدرسة إلى «مدارس الأندلس» بنجاح.");
        toast.success("تم تغيير اسم المدرسة إلى «مدارس الأندلس» بنجاح");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload500Excel = async () => {
    setBusyAction("export");
    try {
      const XLSX = await import("xlsx");
      const generated = generateRealisticAndalusEmployees(500);
      const headers = IMPORT_COLUMNS.map((c) => (c.required ? `${c.ar} *` : c.ar));
      const sheetRows = generated.map((emp) => {
        const row = toExcelImportRow(emp);
        return IMPORT_COLUMNS.map((c) => row[c.key] ?? "");
      });
      const ws = XLSX.utils.aoa_to_sheet([headers, ...sheetRows]);
      ws["!cols"] = headers.map(() => ({ wch: 22 }));
      const wb = XLSX.utils.book_new();
      wb.Workbook = { Views: [{ RTL: true }] } as any;
      XLSX.utils.book_append_sheet(wb, ws, "موظفو مدارس الأندلس");
      XLSX.writeFile(wb, "بيانات_500_موظف_مدارس_الأندلس.xlsx");
      toast.success("تم تحميل ملف إكسيل الـ 500 موظف لمدارس الأندلس");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanupBatch = async () => {
    const companyId = company?.id;
    if (!isUuid(companyId) || seededCount === 0) return;
    setBusyAction("cleanup");
    setProgressText("جاري حذف دفعة الـ 500 موظف التجريبيين فقط...");
    setProgressPct(40);
    try {
      const { error } = await supabase
        .from("employees")
        .delete()
        .eq("company_id", companyId)
        .like("employee_no", `${ANDALUS_REALISTIC_EMP_PREFIX}%`)
        .contains("metadata", { seedBatch: ANDALUS_REALISTIC_SEED_BATCH_ID });

      if (error) throw new Error(error.message);
      await queryClient.invalidateQueries();
      await refreshCoreData();
      setProgressPct(100);
      setProgressText("تم حذف دفعة الموظفين التجريبيين بنجاح.");
      toast.success("تم حذف دفعة الموظفين التجريبيين (AND-1001..1500) بنجاح");
    } catch (err: any) {
      toast.error(err?.message || "تعذر حذف الدفعة التجريبية");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <section
      data-testid="andalus-500-seed-panel"
      dir="rtl"
      className="rounded-3xl border border-primary/30 bg-gradient-to-l from-primary/[0.06] via-card to-card p-5 shadow-2xs space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <h2 className="text-base font-black text-foreground">
              ضبط «مدارس الأندلس» + تصفير القديم وتثبيت 500 موظف نظيف فقط
            </h2>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                alreadyRenamed
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/30"
              }`}
            >
              المنشأة الحالية: {company?.legalNameAr || "—"}
            </Badge>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                totalEmployees === 500
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-primary/10 text-primary border-primary/20"
              }`}
            >
              إجمالي الموظفين الحاليين: {totalEmployees} (المستهدف: 500 فقط)
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            ضغطة واحدة تقوم بتغيير اسم المدرسة إلى <strong>«مدارس الأندلس»</strong>، ومسح كافة سجلات الموظفين القدامى ({totalEmployees}) وأي سلف أو إجازات أو حضور أو طلبات مرتبطة بهم، ثم إدراج <strong>500 موظف واقعي نظيف بالضبط</strong> بملفات كاملة دون أي سلف أو إجازات أو حركات سابقة (مع الإبقاء على اللوائح والأقسام والصلاحيات كما هي).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            data-testid="andalus-replace-exact-500-btn"
            disabled={busyAction !== null}
            onClick={handleReplaceWithExact500}
            className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
          >
            {busyAction === "replace_500" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            تصفير القديم وتثبيت مدارس الأندلس + 500 موظف فقط
          </Button>

          {!alreadyRenamed && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="andalus-rename-only-btn"
              disabled={busyAction !== null}
              onClick={handleRenameOnly}
              className="rounded-full text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
            >
              {busyAction === "rename" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Building2 className="h-3.5 w-3.5 text-primary" />
              )}
              تغيير الاسم فقط
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="andalus-export-500-xlsx-btn"
            disabled={busyAction !== null}
            onClick={handleDownload500Excel}
            className="rounded-full text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
          >
            {busyAction === "export" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            تحميل Excel (500)
          </Button>

          {seededCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              data-testid="andalus-cleanup-500-btn"
              disabled={busyAction !== null}
              onClick={handleCleanupBatch}
              className="rounded-full text-xs font-bold h-9 px-3 gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              {busyAction === "cleanup" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              حذف دفعة الـ 500
            </Button>
          )}
        </div>
      </div>

      {isExactlyReady && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <Users className="h-4 w-4 shrink-0" />
          <span>النظام مضبوط الآن على «مدارس الأندلس» بـ 500 موظف نظيف فقط بدون أي سلف أو إجازات.</span>
        </div>
      )}

      {(progressText || progressPct > 0) && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-foreground">{progressText}</span>
            <span className="font-mono text-primary">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
};
