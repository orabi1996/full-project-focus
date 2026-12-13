import { format } from "date-fns";

export const attendanceLabels: Record<string, string> = {
  present: "حاضر بالموعد",
  late: "متأخر",
  absent: "غائب",
  leave: "إجازة",
  remote: "عمل عن بُعد",
};

export function attendanceLabel(status: string) {
  return Object.prototype.hasOwnProperty.call(attendanceLabels, status) ? attendanceLabels[status] : "غير محدد";
}

// Calendar inputs are local dates. Converting midnight to UTC can shift the day.
export function attendanceMonth(now = new Date()) {
  return { from: format(now, "yyyy-MM-01"), to: format(now, "yyyy-MM-dd") };
}
