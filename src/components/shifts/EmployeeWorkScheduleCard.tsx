import React from "react";
import { Clock, CalendarDays, MapPin, ShieldCheck, Timer } from "lucide-react";
import { Badge } from "../ui/badge";
import {
  ARABIC_WEEKDAYS,
  type ResolvedEmployeeWorkSchedule,
} from "../../lib/domains/shifts/employee-schedule-resolver";
import type { ShiftDefinition } from "../../types";

interface EmployeeWorkScheduleCardProps {
  schedule: ResolvedEmployeeWorkSchedule;
  compact?: boolean;
  editable?: boolean;
  shifts?: ShiftDefinition[];
  selectedShiftId?: string;
  onSelectShift?: (shiftId: string) => void;
  testId?: string;
}

export const EmployeeWorkScheduleCard: React.FC<EmployeeWorkScheduleCardProps> = ({
  schedule,
  compact = false,
  editable = false,
  shifts = [],
  selectedShiftId = "",
  onSelectShift,
  testId = "employee-work-schedule-card",
}) => {
  const todayDow = new Date().getDay();

  return (
    <div
      data-testid={testId}
      className="rounded-3xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-start gap-2.5">
          <div
            className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0 border border-border/50"
            style={{
              backgroundColor: `${schedule.color}18`,
              color: schedule.color,
            }}
          >
            <Clock className="h-4 w-4" />
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-foreground">
                جدول الدوام ومواعيد الحضور والانصراف المسندة
              </h3>
              <Badge
                variant="outline"
                className="text-[10px] font-bold rounded-full border-primary/30 text-primary bg-primary/5"
              >
                {schedule.sourceLabelAr}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-semibold">
              <span className="inline-flex items-center gap-1.5 text-foreground font-bold">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: schedule.color }}
                />
                {schedule.shiftNameAr}
              </span>
              {schedule.shiftCode && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground">
                  {schedule.shiftCode}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3 text-primary" />
                {schedule.locationName}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className={`text-[10px] font-bold rounded-full px-2.5 py-0.5 ${
              schedule.isTodayRestDay
                ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-300/70"
                : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-300/70"
            }`}
          >
            {schedule.isTodayRestDay ? "يوم راحة أسبوعية اليوم" : "يوم دوام رسمي اليوم"}
          </Badge>
          <Badge variant="secondary" className="text-[10px] font-bold rounded-full px-2.5 py-0.5">
            {schedule.shiftTypeLabelAr}
          </Badge>
        </div>
      </div>

      {/* HR Editable Shift Assignment Selector */}
      {editable && onSelectShift && (
        <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <span className="font-black text-foreground block">
              إسناد وردية / جدول دوام مخصص للموظف
            </span>
            <span className="text-[11px] text-muted-foreground">
              اختر وردية مخصصة أو اتركه على «افتراضي الفرع» لتطبيق وردية مقر العمل تلقائياً
            </span>
          </div>
          <select
            data-testid="employee-shift-select"
            value={selectedShiftId}
            onChange={(e) => onSelectShift(e.target.value)}
            className="h-9 min-w-[230px] rounded-xl border border-border/80 bg-card px-3 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="">افتراضي الفرع / مقر العمل (تلقائي)</option>
            {shifts
              .filter((s) => s.status !== "archived")
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nameAr} ({s.startTime.slice(0, 5)} - {s.endTime.slice(0, 5)})
                </option>
              ))}
          </select>
        </div>
      )}

      {/* Key Timings Grid */}
      <div className={`grid grid-cols-2 ${compact ? "lg:grid-cols-4" : "sm:grid-cols-4"} gap-2.5 text-xs`}>
        <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1">
          <span className="text-[10px] font-bold text-muted-foreground block">موعد الحضور</span>
          <span
            data-testid={`${testId}-start-time`}
            className="text-sm sm:text-base font-black font-mono text-emerald-700 dark:text-emerald-300 block"
          >
            {schedule.startTimeFormatted}
          </span>
          <span className="text-[10px] text-muted-foreground font-semibold block">
            فترة السماح: {schedule.graceMinutesArrival} دقيقة
          </span>
        </div>

        <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-3 space-y-1">
          <span className="text-[10px] font-bold text-muted-foreground block">موعد الانصراف</span>
          <span
            data-testid={`${testId}-end-time`}
            className="text-sm sm:text-base font-black font-mono text-sky-700 dark:text-sky-300 block"
          >
            {schedule.endTimeFormatted}
          </span>
          <span className="text-[10px] text-muted-foreground font-semibold block">
            سماح مبكر: {schedule.graceMinutesDeparture} دقيقة
          </span>
        </div>

        <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
          <span className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
            <Timer className="h-3 w-3 text-primary" />
            ساعات العمل اليومية
          </span>
          <span className="text-sm sm:text-base font-black font-mono text-foreground block">
            {schedule.dailyHours} ساعة
          </span>
          <span className="text-[10px] text-muted-foreground font-semibold block">
            استراحة: {schedule.breakMinutes} دقيقة
          </span>
        </div>

        <div className="rounded-2xl border border-border/70 bg-muted/20 p-3 space-y-1">
          <span className="text-[10px] font-bold text-muted-foreground flex items-center gap-1">
            <CalendarDays className="h-3 w-3 text-primary" />
            أيام العمل الأسبوعية
          </span>
          <span className="text-xs sm:text-sm font-black text-foreground block leading-snug">
            {schedule.workDaysSummaryAr}
          </span>
          <span className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold block">
            الراحة: {schedule.restDaysSummaryAr}
          </span>
        </div>
      </div>

      {/* 7-Day Visual Schedule Strip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-bold text-muted-foreground">
          <span>توزيع أيام الدوام والراحة الأسبوعية</span>
          {schedule.overtimeEligible && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              مؤهل للعمل الإضافي
            </span>
          )}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {ARABIC_WEEKDAYS.map((wd) => {
            const isWorkDay = schedule.workDays.includes(wd.day);
            const isToday = wd.day === todayDow;
            return (
              <div
                key={wd.day}
                className={`rounded-xl px-1.5 py-2 text-center border transition-colors ${
                  isToday
                    ? "ring-2 ring-primary/50 border-primary/70"
                    : "border-border/60"
                } ${
                  isWorkDay
                    ? "bg-primary/10 text-foreground"
                    : "bg-amber-500/10 text-amber-800 dark:text-amber-200"
                }`}
              >
                <span className="text-[10px] font-black block truncate">{wd.shortAr}</span>
                <span
                  className={`text-[9px] font-bold block mt-0.5 ${
                    isWorkDay ? "text-primary" : "text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {isWorkDay ? `${schedule.startTime}` : "راحة"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
