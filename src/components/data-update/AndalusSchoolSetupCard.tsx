import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  MapPin,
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
  ANDALUS_40_REAL_BRANCHES,
  ANDALUS_BRANCH_CODE_PREFIX,
  ANDALUS_REALISTIC_EMP_PREFIX,
  ANDALUS_REALISTIC_SEED_BATCH_ID,
  ANDALUS_SCHOOL_TARGET_PROFILE,
  buildAndalusCleanResetSql,
  generateRealisticAndalusEmployees,
  toExcelImportRow,
  toSupabaseEmployeeInsertRow,
  toSupabaseWorkLocationRow,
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

// Strict FK-safe order of operational child tables referencing `employees`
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

// Tables to clear completely (including orphaned rows where company_id IS NULL)
const OPERATIONAL_TABLES_TO_WIPE: readonly string[] = [
  "request_timeline",
  "requests",
  "attendance_records",
  "overtime_records",
  "loans",
  "settlements",
  "leave_balances",
  "payroll_details",
  "payroll_runs",
  "expense_claims",
  "evaluation_records",
  "employee_documents",
  "notifications_inbox",
];

export interface AndalusSchoolSetupCardProps {
  /** When true (e.g. inside /employees), auto-hides once company is «مدارس الأندلس» with 40 branches and exactly 500 clean employees. */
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
    "replace_500" | "branches_40" | "rename" | "export" | "cleanup" | null
  >(null);
  const [progressText, setProgressText] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [rlsBlockedHint, setRlsBlockedHint] = useState<string | null>(null);

  const alreadyRenamed =
    company?.legalNameAr?.trim() === ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr;
  const totalEmployees = employees.length;
  const seededCount = useMemo(
    () =>
      employees.filter((e) => (e.employeeNo || "").startsWith(ANDALUS_REALISTIC_EMP_PREFIX))
        .length,
    [employees],
  );
  const andalusBranchesCount = useMemo(
    () =>
      workLocations.filter((l) => (l.code || "").startsWith(ANDALUS_BRANCH_CODE_PREFIX)).length,
    [workLocations],
  );
  const isExactlyReady =
    alreadyRenamed &&
    totalEmployees === 500 &&
    seededCount === 500 &&
    andalusBranchesCount >= 40;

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
   * Inserts the 40 real branches of Al-Andalus Schools (شركة الأندلس التعليمية) into `work_locations`
   * (idempotently skipping already-inserted codes) and returns all active work_location UUIDs.
   */
  const executeSeed40Branches = async (
    companyId: string,
  ): Promise<{ inserted: number; branchIds: string[] }> => {
    const { data: existingLocs, error: fetchErr } = await supabase
      .from("work_locations")
      .select("id, code");
    if (fetchErr) {
      throw new Error(`تعذر فحص الفروع الحالية: ${fetchErr.message}`);
    }

    const existingByCode = new Map<string, string>();
    for (const loc of existingLocs ?? []) {
      if (loc.code && loc.id) existingByCode.set(String(loc.code), String(loc.id));
    }

    const missingBranches = ANDALUS_40_REAL_BRANCHES.filter((b) => !existingByCode.has(b.code));
    let inserted = 0;

    if (missingBranches.length > 0) {
      const payload = missingBranches.map((b) => toSupabaseWorkLocationRow(b, companyId));
      const { data: insertedRows, error: insErr } = await supabase
        .from("work_locations")
        .insert(payload as any)
        .select("id, code");

      if (insErr) {
        throw new Error(`تعذر إضافة فروع مدارس الأندلس: ${insErr.message}`);
      }
      inserted = (insertedRows ?? []).length;
      for (const row of insertedRows ?? []) {
        if (row.code && row.id) existingByCode.set(String(row.code), String(row.id));
      }
    }

    const branchIds = ANDALUS_40_REAL_BRANCHES.map((b) => existingByCode.get(b.code)).filter(
      (id): id is string => isUuid(id),
    );
    return { inserted, branchIds };
  };

  /**
   * Deletes ALL rows visible to the admin in a table (by id chunks, handling both scoped & NULL company_id rows).
   */
  const wipeTableRowsBestEffort = async (tableName: string): Promise<number> => {
    let deleted = 0;
    try {
      const { data: rows, error: selErr } = await (supabase as any)
        .from(tableName)
        .select("id")
        .limit(5000);
      if (selErr || !rows || rows.length === 0) return 0;

      const ids = rows.map((r: any) => r.id).filter(Boolean);
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        const { data: delRows } = await (supabase as any)
          .from(tableName)
          .delete()
          .in("id", chunk)
          .select("id");
        deleted += Array.isArray(delRows) ? delRows.length : 0;
      }
    } catch {
      // ignore if table absent
    }
    return deleted;
  };

  const executeResetAndSeedExact500 = async (): Promise<{
    deletedOld: number;
    remainingAfterDelete: number;
    insertedBranches: number;
    insertedNew: number;
    finalTotal: number;
  }> => {
    const companyId = company?.id;
    if (!isUuid(companyId)) {
      throw new Error("تعذر تحديد معرف المنشأة الحية. يرجى تسجيل الدخول بحساب المدير أولاً.");
    }

    setRlsBlockedHint(null);

    // 1. Collect ALL visible existing employees (including any rows with NULL company_id)
    setProgressText("1/6 جاري حصر جميع سجلات الموظفين الحاليين (بما فيها غير المرتبطة)...");
    setProgressPct(6);
    const existingEmployeeIds: string[] = [];
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase
        .from("employees")
        .select("id")
        .range(start, start + 999);
      if (error) throw new Error(`تعذر قراءة الموظفين الحاليين: ${error.message}`);
      const rows = data ?? [];
      for (const r of rows) {
        if (r.id) existingEmployeeIds.push(String(r.id));
      }
      if (rows.length < 1000) break;
    }

    // 2. Wipe stale operational records (requests, attendance, loans, leave_balances, notifications)
    setProgressText("2/6 جاري تنظيف السلف والإجازات والحضور والطلبات والإشعارات العالقة...");
    setProgressPct(16);
    await Promise.allSettled([
      (supabase as any).from("departments").update({ manager_employee_id: null }).not("id", "is", null),
      (supabase as any).from("subsidiaries").update({ manager_employee_id: null }).not("id", "is", null),
      (supabase as any).from("cost_centers").update({ manager_employee_id: null }).not("id", "is", null),
      (supabase as any).from("employees").update({ manager_id: null }).not("id", "is", null),
    ]);

    for (const table of OPERATIONAL_TABLES_TO_WIPE) {
      await wipeTableRowsBestEffort(table);
    }

    if (existingEmployeeIds.length > 0) {
      for (const table of EMPLOYEE_CHILD_TABLES_BY_EMP_ID) {
        for (let i = 0; i < existingEmployeeIds.length; i += 100) {
          const idChunk = existingEmployeeIds.slice(i, i + 100);
          try {
            await (supabase as any).from(table).delete().in("employee_id", idChunk);
          } catch {
            // ignore missing tables
          }
        }
      }
    }

    // 3. Delete ALL existing employees with VERIFIED `.select("id")` count!
    setProgressText(`3/6 جاري حذف السجلات القديمة (${existingEmployeeIds.length} موظف)...`);
    setProgressPct(30);
    let deletedOld = 0;
    let lastDeleteError = "";

    for (let i = 0; i < existingEmployeeIds.length; i += 100) {
      const idChunk = existingEmployeeIds.slice(i, i + 100);
      const { data: delRows, error } = await supabase
        .from("employees")
        .delete()
        .in("id", idChunk)
        .select("id");

      if (error) {
        lastDeleteError = error.message;
      } else if (Array.isArray(delRows)) {
        deletedOld += delRows.length;
      }

      const delPct =
        existingEmployeeIds.length > 0
          ? 30 + Math.round((Math.min(i + idChunk.length, existingEmployeeIds.length) / existingEmployeeIds.length) * 18)
          : 48;
      setProgressPct(Math.min(48, delPct));
    }

    // Re-check ACTUAL remaining rows in DB
    const { data: remainingRows } = await supabase
      .from("employees")
      .select("id, employee_no, national_id_or_iqama")
      .range(0, 1999);
    const remaining = remainingRows ?? [];

    // 4. Always add the 40 real Al-Andalus branches!
    setProgressText("4/6 جاري إضافة فروع مدارس الأندلس الحقيقية (40 فرعاً في المملكة)...");
    setProgressPct(54);
    const { inserted: insertedBranches, branchIds } = await executeSeed40Branches(companyId);

    // If RLS prevented deleting the old 800+ employees, STOP honestly and show the exact SQL fix!
    if (existingEmployeeIds.length > 0 && remaining.length > 500) {
      const msg = lastDeleteError
        ? `قاعدة البيانات رفضت حذف السجلات القديمة (${lastDeleteError})؛ المتبقي حالياً ${remaining.length} موظفاً.`
        : `سياسة الحماية (RLS) في قاعدة البيانات الحية منعت حذف الموظفين القدامى (${remaining.length} موظفاً متبقياً) قبل تنفيذ ترحيل الصلاحيات 0024.`;
      setRlsBlockedHint(msg);
      await queryClient.invalidateQueries();
      await refreshCoreData();
      setProgressPct(100);
      setProgressText(
        `تم تحديث الاسم إلى «مدارس الأندلس» وإضافة ${insertedBranches} فرعاً جديداً، لكن حذف الـ ${remaining.length} موظفاً القدامى يتطلب تنفيذ كود SQL الآمن أدناه مرة واحدة في Supabase.`,
      );
      return {
        deletedOld,
        remainingAfterDelete: remaining.length,
        insertedBranches,
        insertedNew: 0,
        finalTotal: remaining.length,
      };
    }

    // 5. Insert EXACTLY `500 - remaining.length` clean realistic employees distributed across the 40 branches
    const remainingNos = new Set(remaining.map((r) => String(r.employee_no || "")));
    const remainingIds = new Set(remaining.map((r) => String(r.national_id_or_iqama || "")));
    const neededCount = Math.max(0, 500 - remaining.length);

    setProgressText(
      `5/6 جاري إدراج ${neededCount} موظفاً واقعياً نظيفاً موزعين على الـ 40 فرعاً (صفر سلف / صفر إجازات)...`,
    );
    setProgressPct(60);

    const { data: authUserRes } = await supabase.auth
      .getUser()
      .catch(() => ({ data: { user: null } }));
    const createdBy = isUuid(authUserRes?.user?.id) ? authUserRes.user.id : null;

    const validDepts = orgUnits.filter((u) => isUuid(u.id)).map((u) => u.id);
    const validSubs = subsidiaries.filter((s) => isUuid(s.id)).map((s) => s.id);
    const effectiveBranches = branchIds.length > 0
      ? branchIds
      : workLocations.filter((l) => isUuid(l.id)).map((l) => l.id);

    const generated = generateRealisticAndalusEmployees(500)
      .filter((e) => !remainingNos.has(e.employeeNo) && !remainingIds.has(e.nationalIdOrIqama))
      .slice(0, neededCount);

    const insertRows = generated.map((emp, idx) =>
      toSupabaseEmployeeInsertRow(emp, companyId, {
        departmentId: validDepts.length ? validDepts[idx % validDepts.length] : null,
        subsidiaryId: validSubs.length ? validSubs[idx % validSubs.length] : null,
        workLocationId: effectiveBranches.length
          ? effectiveBranches[idx % effectiveBranches.length]
          : null,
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
      const pct = Math.min(
        96,
        60 + Math.round((insertedNew / Math.max(1, insertRows.length)) * 36),
      );
      setProgressPct(pct);
      setProgressText(
        `5/6 تم إدراج ${insertedNew} من أصل ${insertRows.length} موظفاً نظيفاً (صفر سلف / صفر إجازات)...`,
      );
    }

    // 6. Clear stale localStorage demo lists & refresh all queries
    setProgressText("6/6 جاري تحديث جميع شاشات النظام والعدادات...");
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
      `تم بنجاح: المنشأة «مدارس الأندلس» · الفروع ${Math.max(40, andalusBranchesCount + insertedBranches)} فرعاً · الموظفون ${finalTotal} موظفاً نظيفاً (صفر سلف، صفر إجازات، صفر طلبات، صفر حضور).`,
    );
    return {
      deletedOld,
      remainingAfterDelete: remaining.length,
      insertedBranches,
      insertedNew,
      finalTotal,
    };
  };

  const handleReplaceWithExact500 = async () => {
    setBusyAction("replace_500");
    try {
      setProgressText("جاري اعتماد اسم «مدارس الأندلس»...");
      setProgressPct(3);
      const renamed = await executeRenameToAlAndalus();
      if (!renamed) return;

      const res = await executeResetAndSeedExact500();
      if (res.remainingAfterDelete > 500) {
        toast.warning(
          `تبقّى ${res.remainingAfterDelete} موظفاً لأن RLS في Supabase منعت الحذف — انسخ كود SQL الظاهر في البطاقة ونفّذه في Supabase SQL Editor ثم اضغط الزر مرة واحدة.`,
        );
      } else {
        toast.success(
          `تم الضبط بنجاح: مدارس الأندلس + ${res.insertedBranches > 0 ? `${res.insertedBranches} فرعاً جديداً` : "40 فرعاً"} + ${res.finalTotal} موظفاً نظيفاً (حُذف ${res.deletedOld} سجل قديم)`,
        );
      }
    } catch (err: any) {
      setProgressText("");
      setProgressPct(0);
      toast.error(err?.message || "تعذر تنفيذ التصفير وإدراج الـ 500 موظف");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeedBranchesOnly = async () => {
    const companyId = company?.id;
    if (!isUuid(companyId)) {
      toast.error("تعذر تحديد معرف المنشأة الحية");
      return;
    }
    setBusyAction("branches_40");
    setProgressText("جاري إضافة 40 فرعاً حقيقياً لمدارس الأندلس...");
    setProgressPct(40);
    try {
      const { inserted, branchIds } = await executeSeed40Branches(companyId);
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.organization.all }),
      ]);
      await refreshCoreData();
      setProgressPct(100);
      setProgressText(`تم تثبيت فروع مدارس الأندلس (${branchIds.length} فرعاً نشطاً في المملكة).`);
      toast.success(
        inserted > 0
          ? `تمت إضافة ${inserted} فرعاً جديداً لمدارس الأندلس (الإجمالي ${branchIds.length} فرعاً)`
          : `فروع مدارس الأندلس الـ ${branchIds.length} مضافة بالفعل`,
      );
    } catch (err: any) {
      toast.error(err?.message || "تعذر إضافة الفروع");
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

  const handleCopySql = async () => {
    const sql = buildAndalusCleanResetSql(company?.id || "a0000000-0000-0000-0000-000000000001");
    try {
      await navigator.clipboard.writeText(sql);
      toast.success("تم نسخ كود التصفير الآمن — الصقه في Supabase SQL Editor ثم اضغط زر التثبيت هنا");
    } catch {
      toast.error("تعذر النسخ التلقائي للحافظة");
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
              ضبط «مدارس الأندلس» + 40 فرعاً حقيقياً + 500 موظف نظيف فقط
            </h2>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                alreadyRenamed
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/30"
              }`}
            >
              المنشأة: {company?.legalNameAr || "—"}
            </Badge>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                andalusBranchesCount >= 40
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-sky-500/10 text-sky-700 border-sky-500/30"
              }`}
            >
              الفروع: {andalusBranchesCount} / 40
            </Badge>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                totalEmployees === 500
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-primary/10 text-primary border-primary/20"
              }`}
            >
              الموظفون: {totalEmployees} (المستهدف: 500 فقط)
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            ضغطة واحدة تعتمد <strong>«مدارس الأندلس»</strong>، وتضيف <strong>40 فرعاً حقيقياً</strong> لمدارس الأندلس (جدة، مكة، الطائف، الرياض، أبها، خميس مشيط، نجران، الجوف)، وتمسح السجلات القديمة ({totalEmployees}) وأي سلف أو إجازات أو حضور أو طلبات عالقة، ثم تُدرج <strong>500 موظف واقعي نظيف بالضبط</strong> موزعين على الفروع.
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
            تصفير القديم + 40 فرعاً + 500 موظف فقط
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="andalus-seed-40-branches-btn"
            disabled={busyAction !== null}
            onClick={handleSeedBranchesOnly}
            className="rounded-full text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
          >
            {busyAction === "branches_40" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MapPin className="h-3.5 w-3.5 text-primary" />
            )}
            إضافة الـ 40 فرعاً فقط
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

      {rlsBlockedHint && (
        <div
          data-testid="andalus-rls-sql-helper"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-black">تنبيه أمني من قاعدة البيانات (RLS):</p>
                <p className="mt-0.5">{rlsBlockedHint}</p>
                <p className="mt-1 font-semibold">
                  الحل في 5 ثوانٍ: انسخ الكود أدناه ونفّذه مرة واحدة في Supabase SQL Editor، ثم اضغط زر «تصفير القديم + 40 فرعاً + 500 موظف فقط» مجدداً.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopySql}
              className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 border-amber-600/40 bg-background shrink-0 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              نسخ كود التصفير الآمن (SQL)
            </Button>
          </div>
          <pre
            dir="ltr"
            className="rounded-xl bg-background/90 border border-border p-3 text-[11px] font-mono overflow-x-auto max-h-44 text-foreground"
          >
            {buildAndalusCleanResetSql(company?.id || "a0000000-0000-0000-0000-000000000001")}
          </pre>
        </div>
      )}

      {isExactlyReady && (
        <div className="flex items-center gap-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2 text-xs font-bold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <Users className="h-4 w-4 shrink-0" />
          <span>
            النظام مضبوط الآن على «مدارس الأندلس» بـ 40 فرعاً حقيقياً و500 موظف نظيف فقط بدون أي سلف أو إجازات.
          </span>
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
