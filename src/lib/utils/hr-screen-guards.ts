export function validDocumentOwner(id: string, category: string, employees: readonly { id: string }[]) {
  if (!id || !category) return false;
  if (id === "company-hq") return category === "company" || category === "policy";
  return category !== "company" && category !== "policy" && employees.some(e => e.id === id);
}

export function normalizeHrSearch(value: unknown) {
  return String(value ?? "").trim().toLowerCase()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}

export function notificationPath(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^\/(?!\/)/.test(value) || /[\\\s\u0000-\u001f]/.test(value)) return;
  const url = new URL(value, "https://local.invalid");
  if (url.origin === "https://local.invalid" && !url.pathname.startsWith("//")) return value;
  return undefined;
}
