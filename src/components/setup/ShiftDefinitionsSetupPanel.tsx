import React, { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useApp } from "../../lib/context/AppContext";
import { canManageModule } from "../../lib/auth/permissions";
import {
  Clock,
  Plus,
  Pencil,
  Archive,
  Sun,
  Moon,
  Split,
  Sliders,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useShiftDefinitions, useShiftMutations } from "../../lib/domains/shifts";
import type { ShiftDefinition } from "../../types";
import { ShiftDefinitionModal } from "../shifts/ShiftDefinitionModal";
import { WorkweekConfigCard } from "../shifts/WorkweekConfigCard";

interface QuickShiftPreset {
  code: string;
  nameAr: string;
  nameEn: string;
  timeRangeLabel: string;
  subtitleAr: string;
  type: ShiftDefinition["type"];
  startTime: string;
  endTime: string;
  flexibleHours?: number;
  graceMinutesArrival: number;
  graceMinutesDeparture: number;
  minRestHoursAfter: number;
  color: string;
}

const SHIFT_QUICK_PRESETS: readonly QuickShiftPreset[] = [
  {
    code: "SH-MORNING",
    nameAr: "الدوام الصباحي القياسي",
    nameEn: "Standard Morning Shift",
    timeRangeLabel: "08:00 - 16:00",
    subtitleAr: "دوام ثابت 8 ساعات • سماح 15 دقيقة",
    type: "fixed",
    startTime: "08:00",
    endTime: "16:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 0,
    minRestHoursAfter: 12,
    color: "#0284c7",
  },
  {
    code: "SH-FLEX",
    nameAr: "الدوام المرن",
    nameEn: "Flexible Shift",
    timeRangeLabel: "09:00 - 17:00",
    subtitleAr: "دوام مرن 8 ساعات • سماح 30 دقيقة",
    type: "flexible",
    startTime: "09:00",
    endTime: "17:00",
    flexibleHours: 8,
    graceMinutesArrival: 30,
    graceMinutesDeparture: 0,
    minRestHoursAfter: 12,
    color: "#0d9488",
  },
  {
    code: "SH-EVENING",
    nameAr: "الوردية المسائية",
    nameEn: "Evening Shift",
    timeRangeLabel: "14:00 - 22:00",
    subtitleAr: "وردية مسائية ثابتة • راحة 11 ساعة",
    type: "fixed",
    startTime: "14:00",
    endTime: "22:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 0,
    minRestHoursAfter: 11,
    color: "#7c3aed",
  },
] as const;

export const ShiftDefinitionsSetupPanel: React.FC = () => {
  const navigate = useNavigate();
  const { company, currentRole, language } = useApp();
  const canManage = canManageModule(currentRole, "shifts");

  const companyId = company?.id;
  const companyName = company?.legalNameAr || company?.legalNameEn || "المنشأة";

  const { shifts, refetch } = useShiftDefinitions(companyId);
  const { addShift, archiveShift } = useShiftMutations(companyId);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftDefinition | null>(null);
  const [creatingPresetCode, setCreatingPresetCode] = useState<string | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const handleOpenCreate = () => {
    setEditingShift(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (sh: ShiftDefinition) => {
    setEditingShift(sh);
    setIsModalOpen(true);
  };

  const isPresetPresent = (preset: QuickShiftPreset) =>
    shifts.some(
      (sh) =>
        sh.code?.trim().toUpperCase() === preset.code.toUpperCase() ||
        sh.nameAr?.trim() === preset.nameAr.trim(),
    );

  const handleCreateQuickPreset = async (preset: QuickShiftPreset) => {
    if (isPresetPresent(preset) || creatingPresetCode) return;
    setCreatingPresetCode(preset.code);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const ok = await addShift({
        companyId,
        code: preset.code,
        nameAr: preset.nameAr,
        nameEn: preset.nameEn,
        color: preset.color,
        type: preset.type,
        startTime: preset.startTime,
        endTime: preset.endTime,
        flexibleHours: preset.flexibleHours,
        graceMinutesArrival: preset.graceMinutesArrival,
        graceMinutesDeparture: preset.graceMinutesDeparture,
        overtimeEligible: true,
        allowSinglePunch: false,
        breakType: "none",
        autoDeductBreaks: false,
        minRestHoursAfter: preset.minRestHoursAfter,
        effectiveFrom: todayIso,
      });
      if (ok) {
        await refetch();
      }
    } finally {
      setCreatingPresetCode(null);
    }
  };

  const handleArchive = async (sh: ShiftDefinition) => {
    setArchivingId(sh.id);
    try {
      const ok = await archiveShift(sh.id);
      if (ok) {
        setConfirmArchiveId(null);
        await refetch();
      }
    } finally {
      setArchivingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-lg font-black text-foreground flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" />
              تهيئة قوالب وسياسات الورديات — شركة «{companyName}»
            </h2>
            <Badge variant="outline" className="text-[10px] font-bold border-primary/30 text-primary bg-primary/5 rounded-full px-2.5 py-0.5">
              شاشة التهيئة والحوكمة
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1 max-w-3xl leading-relaxed">
            هذه الشاشة مخصصة حصرياً لتهيئة قوالب الورديات، ساعات العمل الرسمية، فترات السماح، وأيام الأسبوع والراحة المعتمدة، بمعزل تام عن جداول التوزيع اليومية للموظفين وطلبات التبديل.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate({ to: "/shifts" })}
            className="rounded-full text-xs font-bold gap-1.5 h-9 px-4 cursor-pointer border-border/80 hover:bg-secondary"
          >
            الانتقال لجدولة وتوزيع الورديات
            <ArrowLeft className="h-4 w-4" />
          </Button>

          {canManage && (
            <Button
              size="sm"
              onClick={handleOpenCreate}
              className="rounded-full text-xs font-bold gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 cursor-pointer shadow-xs"
            >
              <Plus className="h-4 w-4" />
              تعريف وردية جديدة
            </Button>
          )}
        </div>
      </div>

      {/* One-Click Starter Shift Presets Bar */}
      {canManage && (
        <div
          data-testid="shift-quick-presets-bar"
          className="rounded-3xl border border-primary/20 bg-gradient-to-l from-primary/5 via-card to-card p-4 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-black text-foreground">
                  قوالب ورديات جاهزة بنقرة واحدة
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  أضف الورديات القياسية الأكثر استخداماً فوراً وابدأ تشغيل الحضور والانصراف بدون إعداد يدوي مطوّل.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[10px] font-bold rounded-full border-primary/30 text-primary bg-primary/5">
              إضافة فورية
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {SHIFT_QUICK_PRESETS.map((preset) => {
              const alreadyExists = isPresetPresent(preset);
              const isCreating = creatingPresetCode === preset.code;
              const disabled = alreadyExists || Boolean(creatingPresetCode);

              return (
                <button
                  key={preset.code}
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleCreateQuickPreset(preset)}
                  className={`group flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-right transition-all ${
                    alreadyExists
                      ? "border-emerald-500/30 bg-emerald-500/5 cursor-default opacity-85"
                      : "border-border/80 bg-card hover:border-primary/50 hover:bg-primary/5 cursor-pointer shadow-xs disabled:opacity-60"
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="mt-1 h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.color }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-foreground truncate">
                        {preset.nameAr}
                      </p>
                      <p className="text-[11px] font-mono font-bold text-primary mt-0.5" dir="ltr">
                        {preset.timeRangeLabel}
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {preset.subtitleAr}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    {alreadyExists ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        مضافة مسبقاً
                      </span>
                    ) : isCreating ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        جاري الإضافة...
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <Plus className="h-3 w-3" />
                        إضافة
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Shifts Grid */}
      {shifts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border/80 bg-card p-12 text-center">
          <div className="flex flex-col items-center justify-center gap-3">
            <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center text-muted-foreground">
              <Clock className="h-7 w-7" />
            </div>
            <p className="font-bold text-foreground text-sm">
              لم يتم تعريف أي ورديات عمل بعد بشركة «{companyName}»
            </p>
            <p className="text-xs text-muted-foreground max-w-md">
              الورديات ضرورية لحساب الحضور والانصراف، التأخير، وساعات العمل الإضافية بدقة وفق نظام العمل.
            </p>
            {canManage && (
              <Button
                size="sm"
                onClick={handleOpenCreate}
                className="rounded-full text-xs font-bold gap-1.5 mt-2 bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                تعريف أول وردية الآن
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {shifts.map((sh) => (
            <div
              key={sh.id}
              className={`classera-kpi-card p-5 shadow-xs space-y-3.5 relative overflow-hidden transition-all ${
                sh.status === "archived" ? "opacity-60 bg-muted/30" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-3.5 w-3.5 rounded-full shadow-xs shrink-0"
                    style={{ backgroundColor: sh.color || "#0284c7" }}
                  />
                  <div>
                    <h3 className="font-black text-xs text-foreground">
                      {language === "ar" ? sh.nameAr : sh.nameEn}
                    </h3>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] text-muted-foreground font-mono">{sh.code}</span>
                      {sh.version && sh.version > 1 && (
                        <span className="text-[9px] text-muted-foreground font-mono">v{sh.version}</span>
                      )}
                    </div>
                  </div>
                </div>

                <Badge
                  variant="outline"
                  className={`text-[10px] rounded-full px-2.5 font-bold flex items-center gap-1 ${
                    sh.type === "fixed"
                      ? "bg-sky-500/10 text-sky-700 border-sky-300"
                      : sh.type === "flexible"
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                        : sh.type === "split"
                          ? "bg-amber-500/10 text-amber-700 border-amber-300"
                          : "bg-indigo-500/10 text-indigo-700 border-indigo-300"
                  }`}
                >
                  {sh.type === "fixed" && <Sun className="h-3 w-3" />}
                  {sh.type === "flexible" && <Sliders className="h-3 w-3" />}
                  {sh.type === "split" && <Split className="h-3 w-3" />}
                  {sh.type === "overnight" && <Moon className="h-3 w-3" />}
                  {sh.type === "fixed" ? "ثابت" : sh.type === "flexible" ? "مرن" : sh.type === "split" ? "مقسم" : "ليلي"}
                </Badge>
              </div>

              <div className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 text-xs space-y-2 font-mono">
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-sans">فترة العمل:</span>
                  <span className="font-bold text-foreground">
                    {sh.startTime} - {sh.endTime}
                  </span>
                </div>
                {sh.type === "split" && sh.splitSecondStartTime && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground font-sans">الفترة 2:</span>
                    <span className="font-bold text-amber-700">
                      {sh.splitSecondStartTime} - {sh.splitSecondEndTime}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-sans">سماح حضور:</span>
                  <span className="font-bold text-emerald-600">+{sh.graceMinutesArrival} دقيقة</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground font-sans">راحة بعدها:</span>
                  <span className="font-bold text-foreground">{sh.minRestHoursAfter ?? 11} ساعة</span>
                </div>
              </div>

              {canManage && (
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/40">
                  {confirmArchiveId === sh.id ? (
                    <>
                      <span className="text-[11px] font-bold text-destructive ml-auto">
                        تأكيد أرشفة الوردية؟
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={archivingId === sh.id}
                        onClick={() => setConfirmArchiveId(null)}
                        className="h-8 px-2.5 text-xs font-bold rounded-xl"
                      >
                        إلغاء
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={archivingId === sh.id}
                        onClick={() => void handleArchive(sh)}
                        className="h-8 px-3 text-xs font-bold gap-1 rounded-xl"
                      >
                        {archivingId === sh.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Archive className="h-3.5 w-3.5" />
                        )}
                        تأكيد الأرشفة
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleOpenEdit(sh)}
                        className="h-8 px-2.5 text-xs font-bold gap-1 text-primary hover:bg-primary/10 rounded-xl"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        تعديل
                      </Button>
                      {sh.status !== "archived" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmArchiveId(sh.id)}
                          className="h-8 px-2.5 text-xs font-bold gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-xl"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          أرشفة
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Workweek and Rest Configuration Card */}
      <WorkweekConfigCard companyId={companyId} canManage={canManage} />

      {/* Modal */}
      <ShiftDefinitionModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        initialShift={editingShift}
        companyId={companyId}
        onSuccess={() => {
          refetch();
        }}
      />
    </div>
  );
};
