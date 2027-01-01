import React, { useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, Clock, Plus, Send } from "lucide-react";
import { useApp } from "../../lib/context/AppContext";
import {
  useMyLeaveBalances,
  useLeaveTypes,
  useLeaveMutations,
  useMyLeaveRequests,
} from "../../lib/domains/leaves";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { toast } from "sonner";

const LEAVE_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  approved: {
    label: "معتمد نهائياً",
    className: "bg-emerald-500/10 text-emerald-700 border-emerald-300 dark:text-emerald-300",
  },
  rejected: {
    label: "مرفوض",
    className: "bg-destructive/10 text-destructive border-destructive/30",
  },
  returned: {
    label: "معاد للاستكمال",
    className: "bg-purple-500/10 text-purple-700 border-purple-300 dark:text-purple-300",
  },
  cancelled: {
    label: "مسحوب",
    className: "bg-muted text-muted-foreground border-border",
  },
  pending_approval: {
    label: "قيد الاعتماد",
    className: "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300",
  },
  pending: {
    label: "قيد الاعتماد",
    className: "bg-amber-500/10 text-amber-700 border-amber-300 dark:text-amber-300",
  },
};

function computeInclusiveDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const s = Date.parse(startDate + "T00:00:00Z");
  const e = Date.parse(endDate + "T00:00:00Z");
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) return 0;
  return Math.round((e - s) / 86_400_000) + 1;
}

export const WorkflowEmbeddedLeavesPanel: React.FC = () => {
  const { currentUser, isSaving } = useApp();
  const { balances, isLoading: isBalancesLoading, refetch: refetchBalances } = useMyLeaveBalances(
    undefined,
    currentUser?.id,
  );
  const { leaveTypes } = useLeaveTypes();
  const { requests: myLeaveRequests, isLoading: isReqLoading, refetch: refetchReqs } =
    useMyLeaveRequests();
  const { applyLeave } = useLeaveMutations();

  const [leaveTypeId, setLeaveTypeId] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [isHalfDay, setIsHalfDay] = useState<boolean>(false);
  const [emergencyPhone, setEmergencyPhone] = useState<string>("");
  const [reason, setReason] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const effectiveLeaveTypeId = leaveTypeId || leaveTypes[0]?.id || "";
  const selectedLeaveType = useMemo(
    () => leaveTypes.find((lt) => lt.id === effectiveLeaveTypeId),
    [leaveTypes, effectiveLeaveTypeId],
  );
  const selectedBalance = useMemo(
    () => balances.find((b) => b.leaveTypeId === effectiveLeaveTypeId),
    [balances, effectiveLeaveTypeId],
  );

  const estimatedDays = useMemo(() => {
    if (isHalfDay && startDate) return 0.5;
    return computeInclusiveDays(startDate, endDate);
  }, [startDate, endDate, isHalfDay]);

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isSaving) return;
    if (!effectiveLeaveTypeId) {
      toast.error("يرجى اختيار نوع الإجازة من اللائحة");
      return;
    }
    if (!startDate || (!isHalfDay && !endDate)) {
      toast.error("يرجى تحديد تاريخ بداية ونهاية الإجازة");
      return;
    }
    if (!reason.trim()) {
      toast.error("يرجى كتابة سبب ومبرر الإجازة");
      return;
    }

    setSubmitting(true);
    try {
      const ok = await applyLeave(
        {
          leaveTypeId: effectiveLeaveTypeId,
          startDate,
          endDate: isHalfDay ? startDate : endDate,
          isHalfDay,
          totalDays: estimatedDays || undefined,
          reason: reason.trim(),
          emergencyPhone: emergencyPhone.trim() || undefined,
        },
        currentUser?.id,
      );
      if (ok) {
        setStartDate("");
        setEndDate("");
        setIsHalfDay(false);
        setEmergencyPhone("");
        setReason("");
        await Promise.all([refetchBalances(), refetchReqs()]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="workflow-embedded-leaves-panel">
      {/* 1. Personal Leave Balances Cards */}
      <div className="rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-black text-foreground">
                أرصدتي المعتمدة وفق لائحة الإجازات
              </h2>
              <p className="text-[11px] text-muted-foreground">
                رصيدك الحيّ لكل نوع إجازة معتمد مع إمكانية التقديم المباشر ومتابعة الاعتماد هنا
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className="rounded-full text-[10px] font-bold border-teal-500/30 bg-teal-500/5 text-teal-700 dark:text-teal-300"
          >
            مرتبط مباشرةً بلائحة الإجازات
          </Badge>
        </div>

        {isBalancesLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-muted animate-pulse" />
            ))}
          </div>
        ) : balances.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 p-5 text-center text-xs text-muted-foreground">
            لم يتم ترحيل أرصدة إجازات لهذا العام بعد — لا يزال بإمكانك اختيار نوع الإجازة وتقديم الطلب أدناه.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {balances.map((bal) => (
              <div
                key={bal.id || bal.leaveTypeId}
                className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                  bal.leaveTypeId === effectiveLeaveTypeId
                    ? "border-teal-500/50 bg-teal-500/5"
                    : "border-border/70 bg-muted/20 hover:border-teal-500/30"
                }`}
                onClick={() => setLeaveTypeId(bal.leaveTypeId)}
              >
                <p className="text-xs font-black text-foreground truncate">
                  {bal.leaveTypeNameAr || "إجازة"}
                </p>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-2xl font-black text-teal-600 tabular-nums">
                    {Number(bal.availableBalance ?? 0)}
                  </span>
                  <span className="text-[11px] font-bold text-muted-foreground">يوم متبقٍ</span>
                </div>
                <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                  المستحق: {bal.annualEntitlement} • المستخدم: {bal.usedDays} • المعلق:{" "}
                  {bal.reservedDays ?? 0}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Submit Leave Request Directly Inside Workflows */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        <form
          onSubmit={handleSubmitLeave}
          className="xl:col-span-2 rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4"
        >
          <div className="border-b border-border/60 pb-3">
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <Plus className="h-4 w-4 text-teal-600" aria-hidden="true" />
              تقديم طلب إجازة جديد
            </h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              يُرسل الطلب تلقائياً عبر مسار اعتماد الإجازات ويُحدّث رصيدك فوراً عند الاعتماد
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label htmlFor="wf-leave-type" className="block font-bold">
                نوع الإجازة (حسب اللائحة) *
              </label>
              <select
                id="wf-leave-type"
                value={effectiveLeaveTypeId}
                onChange={(e) => setLeaveTypeId(e.target.value)}
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                {leaveTypes.map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.nameAr} ({lt.maxDaysPerYear} يوم{lt.isPaid ? " • مدفوعة" : " • بدون أجر"})
                  </option>
                ))}
              </select>
              {selectedBalance && (
                <p className="text-[11px] font-bold text-teal-600">
                  الرصيد المتاح لهذا النوع: {selectedBalance.availableBalance} يوم
                </p>
              )}
            </div>

            {selectedLeaveType?.allowHalfDay && (
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHalfDay}
                  onChange={(e) => setIsHalfDay(e.target.checked)}
                  className="size-4 accent-primary"
                />
                طلب نصف يوم إجازة
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="wf-leave-start" className="block font-bold">
                  تاريخ البداية *
                </label>
                <input
                  id="wf-leave-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              {!isHalfDay && (
                <div className="space-y-1.5">
                  <label htmlFor="wf-leave-end" className="block font-bold">
                    تاريخ النهاية *
                  </label>
                  <input
                    id="wf-leave-end"
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              )}
            </div>

            {estimatedDays > 0 && (
              <div className="rounded-xl bg-teal-500/8 border border-teal-500/20 px-3 py-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">المدة التقديرية</span>
                <span className="font-black text-teal-700 dark:text-teal-300 tabular-nums">
                  {estimatedDays} {estimatedDays === 1 ? "يوم" : "أيام"}
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="wf-leave-phone" className="block font-bold text-muted-foreground">
                رقم التواصل أثناء الإجازة (اختياري)
              </label>
              <input
                id="wf-leave-phone"
                type="tel"
                dir="ltr"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="05XXXXXXXX"
                className="w-full h-10 rounded-2xl border border-border/80 bg-muted/40 px-3 text-xs font-mono focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wf-leave-reason" className="block font-bold">
                سبب وملاحظات الإجازة *
              </label>
              <textarea
                id="wf-leave-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="اكتب مبرر الإجازة وأي ترتيبات لتسليم المهام..."
                className="w-full rounded-2xl border border-border/80 bg-muted/40 p-3 text-xs focus:bg-card focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting || isSaving || !effectiveLeaveTypeId || !startDate || (!isHalfDay && !endDate) || !reason.trim()}
              className="w-full rounded-full h-10 text-xs font-bold gap-1.5 bg-teal-600 hover:bg-teal-700 text-white cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {submitting ? "جاري إرسال طلب الإجازة..." : "إرسال طلب الإجازة للاعتماد"}
            </Button>
          </div>
        </form>

        {/* 3. My Leave Requests History */}
        <div className="xl:col-span-3 rounded-3xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-border/60 pb-3">
            <div>
              <h3 className="text-sm font-black text-foreground flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                سجل طلبات إجازاتي ({myLeaveRequests.length})
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                حالة كافة طلبات الإجازات المقدمة من حسابك
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border/60">
            <table className="w-full text-xs">
              <thead className="border-b border-border/60 bg-muted/40 font-bold text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 text-start">المرجع</th>
                  <th className="py-2.5 px-3 text-start">الفترة والمدة</th>
                  <th className="py-2.5 px-3 text-start">التفاصيل</th>
                  <th className="py-2.5 px-3 text-center">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {isReqLoading ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground">
                      جاري تحميل سجل إجازاتك...
                    </td>
                  </tr>
                ) : myLeaveRequests.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-muted-foreground">
                      <CheckCircle2 className="mx-auto h-7 w-7 text-teal-500/50 mb-1.5" />
                      لا توجد طلبات إجازة مسجلة حالياً
                    </td>
                  </tr>
                ) : (
                  myLeaveRequests.map((req) => {
                    const badge =
                      LEAVE_STATUS_LABELS[String(req.status)] ??
                      LEAVE_STATUS_LABELS.pending_approval;
                    return (
                      <tr key={req.id} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-mono font-bold text-primary">
                          {req.referenceNo}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          {String(req.payload?.startDate || "—")} ←{" "}
                          {String(req.payload?.endDate || "—")}
                          {req.payload?.totalDays ? (
                            <span className="ms-1.5 text-muted-foreground">
                              ({String(req.payload.totalDays)} يوم)
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs truncate text-muted-foreground">
                          {String(req.payload?.reason || "—")}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <Badge className={`rounded-full text-[10px] font-bold ${badge.className}`}>
                            {badge.label}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
