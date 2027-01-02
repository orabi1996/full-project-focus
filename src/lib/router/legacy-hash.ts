export const MODULE_ROUTE_MAP: Record<string, string> = {
  dashboard: "/dashboard",
  operations_hub: "/operations-hub",
  "operations-hub": "/operations-hub",
  basic_data_setup: "/basic-data-setup",
  "basic-data-setup": "/basic-data-setup",
  regulations_setup: "/regulations-setup",
  "regulations-setup": "/regulations-setup",
  setup: "/setup",
  organization: "/organization",
  employees: "/employees",
  documents: "/documents",
  rbac: "/rbac",
  workflow: "/workflows",
  leaves: "/leaves",
  attendance: "/attendance",
  shifts: "/shifts",
  payroll: "/payroll",
  loans: "/loans",
  expenses: "/expenses",
  ats: "/recruitment",
  performance: "/performance",
  workforce: "/workforce",
  assets: "/assets",
  reports: "/reports",
  integrations: "/integrations",
  audit: "/audit",
  ess: "/ess",
  onboarding: "/onboarding",
  movements: "/movements",
  learning: "/learning",
  talent: "/talent",
  engagement: "/engagement",
  "employee-relations": "/employee-relations",
  employee_relations: "/employee-relations",
  compensation: "/compensation",
  "country-packs": "/country-packs",
  country_packs: "/country-packs",
  "ai-copilot": "/ai-copilot",
  ai_copilot: "/ai-copilot",
  ai: "/ai-copilot",
  "data-update": "/data-update",
  data_update: "/data-update",
};

export const LEGACY_HASH_MAP: Record<string, string> = {
  "#dashboard": "/dashboard",
  "#operations-hub": "/operations-hub",
  "#operations_hub": "/operations-hub",
  "#basic-data-setup": "/basic-data-setup",
  "#regulations-setup": "/regulations-setup",
  "#setup": "/setup",
  "#organization": "/organization",
  "#employees": "/employees",
  "#documents": "/documents",
  "#rbac": "/rbac",
  "#workflow": "/workflows",
  "#leaves": "/leaves",
  "#attendance": "/attendance",
  "#shifts": "/shifts",
  "#payroll": "/payroll",
  "#loans": "/loans",
  "#expenses": "/expenses",
  "#performance": "/performance",
  "#ats": "/recruitment",
  "#workforce": "/workforce",
  "#assets": "/assets",
  "#reports": "/reports",
  "#integrations": "/integrations",
  "#audit": "/audit",
  "#ess": "/ess",
  "#onboarding": "/onboarding",
  "#movements": "/movements",
  "#learning": "/learning",
  "#talent": "/talent",
  "#engagement": "/engagement",
  "#employee-relations": "/employee-relations",
  "#employee_relations": "/employee-relations",
  "#compensation": "/compensation",
  "#country-packs": "/country-packs",
  "#country_packs": "/country-packs",
  "#ai-copilot": "/ai-copilot",
  "#ai_copilot": "/ai-copilot",
  "#ai": "/ai-copilot",
};

/**
 * Checks whether a given hash fragment corresponds to a known legacy HRMS screen.
 * Ignores Supabase auth redirect tokens (access_token, type=recovery, error).
 */
export function getLegacyHashRedirect(hash: string): string | null {
  if (!hash || !hash.startsWith("#")) return null;
  if (
    hash.includes("access_token") ||
    hash.includes("type=recovery") ||
    hash.includes("error=") ||
    hash.includes("refresh_token")
  ) {
    return null;
  }
  const clean = hash.trim().toLowerCase();
  return LEGACY_HASH_MAP[clean] || null;
}
