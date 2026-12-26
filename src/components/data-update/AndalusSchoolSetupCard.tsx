import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  Download,
  Loader2,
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

export const AndalusSchoolSetupCard: React.FC = () => {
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

  const canManage = canManageModule(currentRole, "employees") || canManageModule(currentRole, "data_update");
  const [busyAction, setBusyAction] = useState<"rename" | "seed" | "both" | "export" | "cleanup" | null>(null);
  const [progressText, setProgressText] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);

  const alreadyRenamed = company?.legalNameAr?.trim() === ANDALUS_SCHOOL_TARGET_PROFILE.legalNameAr;
  const seededCount = useMemo(
    () => employees.filter((e) => (e.employeeNo || "").startsWith(ANDALUS_REALISTIC_EMP_PREFIX)).length,
    [employees],
  );

  if (!canManage) return null;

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

    // Also sync default sponsor in Basic Data Setup local state if it referenced the old school name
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

  const executeSeed500Employees = async (): Promise<{ inserted: number; skipped: number }> => {
    const companyId = company?.id;
    if (!isUuid(companyId)) {
      throw new Error("تعذر تحديد معرف المنشأة الحية. يرجى التأكد من تسجيل الدخول.");
    }

    setProgressText("جاري توليد 500 سجل موظف واقعي (صفر سلف / صفر إجازات)...");
    setProgressPct(8);
    const generated = generateRealisticAndalusEmployees(500);

    // Fetch existing employee numbers & national IDs to avoid duplicates safely
    setProgressText("جاري فحص السجلات الحالية لمنع أي تكرار...");
    setProgressPct(16);
    const existingNos = new Set<string>();
    const existingIds = new Set<string>();
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase
        .from("employees")
        .select("employee_no, national_id_or_iqama")
        .eq("company_id", companyId)
        .range(start, start + 999);
      if (error) throw new Error(`تعذر قراءة سجل الموظفين الحالي: ${error.message}`);
      const rows = data ?? [];
      for (const r of rows) {
        if (r.employee_no) existingNos.add(String(r.employee_no));
        if (r.national_id_or_iqama) existingIds.add(String(r.national_id_or_iqama));
      }
      if (rows.length < 1000) break;
    }

    const validDepts = orgUnits.filter((u) => isUuid(u.id)).map((u) => u.id);
    const validSubs = subsidiaries.filter((s) => isUuid(s.id)).map((s) => s.id);
    const validLocs = workLocations.filter((l) => isUuid(l.id)).map((l) => l.id);

    const { data: authUserRes } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    const createdBy = isUuid(authUserRes?.user?.id) ? authUserRes.user.id : null;

    const toInsert = generated
      .filter((emp) => !existingNos.has(emp.employeeNo) && !existingIds.has(emp.nationalIdOrIqama))
      .map((emp, idx) =>
        toSupabaseEmployeeInsertRow(emp, companyId, {
          departmentId: validDepts.length ? validDepts[idx % validDepts.length] : null,
          subsidiaryId: validSubs.length ? validSubs[idx % validSubs.length] : null,
          workLocationId: validLocs.length ? validLocs[idx % validLocs.length] : null,
          createdBy,
        }),
      );

    const skipped = generated.length - toInsert.length;
    if (toInsert.length === 0) {
      setProgressPct(100);
      setProgressText("جميع الموظفين الـ 500 مدرجون بالفعل في النظام.");
      return { inserted: 0, skipped };
    }

    const chunkSize = 50;
    let inserted = 0;
    for (let i = 0; i < toInsert.length; i += chunkSize) {
      const chunk = toInsert.slice(i, i + chunkSize);
      const { error } = await supabase.from("employees").insert(chunk as any);
      if (error) {
        throw new Error(`تعذر إدراج الدفعة (${i + 1}-${i + chunk.length}): ${error.message}`);
      }
      inserted += chunk.length;
      const pct = Math.min(96, 20 + Math.round((inserted / toInsert.length) * 76));
      setProgressPct(pct);
      setProgressText(`تم إدراج ${inserted} من أصل ${toInsert.length} موظف واقعي (صفر سلف / صفر إجازات)...`);
    }

    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.organization.all }),
    ]);
    await refreshCoreData();

    setProgressPct(100);
    setProgressText(`اكتمل إدراج ${inserted} موظفاً بنجاح (صفر سلف، صفر إجازات، صفر حركات).`);
    return { inserted, skipped };
  };

  const handleRenameOnly = async () => {
    setBusyAction("rename");
    setProgressText("جاري تحديث اسم المدرسة إلى «مدارس الأندلس»...");
    setProgressPct(45);
    try {
      const ok = await executeRenameToAlAndalus();
      if (ok) {
        setProgressPct(100);
        setProgressText("تم تغيير اسم المدرسة إلى «مدارس الأندلس» بنجاح.");
        toast.success("تم تغيير اسم المدرسة إلى «مدارس الأندلس» بنجاح");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSeedOnly = async () => {
    setBusyAction("seed");
    try {
      const { inserted, skipped } = await executeSeed500Employees();
      if (inserted > 0) {
        toast.success(
          `تم إدراج ${inserted} موظفاً واقعياً في «${company.legalNameAr}» بصفر سلف وصفر إجازات${skipped > 0 ? ` (تخطي ${skipped} موجود مسبقاً)` : ""}`,
        );
      } else {
        toast.info("الـ 500 موظف موجودون بالفعل في النظام دون تكرار.");
      }
    } catch (err: any) {
      setProgressText("");
      setProgressPct(0);
      toast.error(err?.message || "تعذر إدراج الـ 500 موظف");
    } finally {
      setBusyAction(null);
    }
  };

  const handleBoth = async () => {
    setBusyAction("both");
    try {
      setProgressText("1/2 جاري تحديث اسم المدرسة إلى «مدارس الأندلس»...");
      setProgressPct(10);
      const renamed = await executeRenameToAlAndalus();
      if (!renamed) return;

      const { inserted, skipped } = await executeSeed500Employees();
      toast.success(
        `تم تحديث الاسم إلى «مدارس الأندلس» وإدراج ${inserted} موظفاً واقعياً (صفر سلف / صفر إجازات)${skipped > 0 ? ` — تخطي ${skipped}` : ""}`,
      );
    } catch (err: any) {
      toast.error(err?.message || "حدث خطأ أثناء التنفيذ");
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
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: queryKeys.employees.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.bootstrap.all }),
      ]);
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
      className="rounded-3xl border border-primary/25 bg-gradient-to-l from-primary/[0.05] via-card to-card p-5 shadow-2xs space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <h2 className="text-base font-black text-foreground">
              تجهيز بيانات «مدارس الأندلس» + 500 موظف واقعي (صفر سلف / صفر إجازات)
            </h2>
            <Badge
              variant="outline"
              className={`rounded-full text-[11px] font-bold ${
                alreadyRenamed
                  ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/30"
              }`}
            >
              {alreadyRenamed ? "الاسم الحالي: مدارس الأندلس" : `الاسم الحالي: ${company?.legalNameAr || "—"}`}
            </Badge>
            <Badge
              variant="outline"
              className="rounded-full text-[11px] font-bold bg-primary/10 text-primary border-primary/20"
            >
              المدرجون من الدفعة: {seededCount} / 500
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            تغيير اسم المنشأة رسمياً إلى <strong>«مدارس الأندلس»</strong> وإدراج <strong>500 موظف واقعي</strong> (هيئة تعليمية، قيادة مدرسية، إدارة، مساندة، صحة ونقل) بأسماء وهويات وآيبانات سعودية صالحة ورواتب وبدلات واقعية — <strong>بدون أي سلف أو إجازات أو أرصدة أو حركات تشغيلية نهائياً</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            data-testid="andalus-run-both-btn"
            disabled={busyAction !== null}
            onClick={handleBoth}
            className="rounded-full text-xs font-bold h-9 px-4 gap-1.5 cursor-pointer"
          >
            {busyAction === "both" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            تنفيذ الاثنين معاً الآن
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
            data-testid="andalus-seed-500-btn"
            disabled={busyAction !== null}
            onClick={handleSeedOnly}
            className="rounded-full text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
          >
            {busyAction === "seed" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Users className="h-3.5 w-3.5 text-primary" />
            )}
            إدراج 500 موظف فقط
          </Button>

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
            تحميل ملف Excel (500)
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
