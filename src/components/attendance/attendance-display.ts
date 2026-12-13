import { getCompanyToday } from "../../lib/utils/timezone-dates";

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

// Resolve one company date so a month rollover cannot split the range.
export function attendanceMonth(timezone?: string) {
  const to = getCompanyToday(timezone);
  return { from: to.slice(0, 8) + "01", to };
}
