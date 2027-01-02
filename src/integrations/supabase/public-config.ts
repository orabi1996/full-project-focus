/**
 * Public browser credentials for the active production backend project (focus-hrms-andalus).
 * Safe to ship: the publishable key cannot bypass Row Level Security.
 * Environment variables still take precedence unless they reference a retired/decommissioned project.
 * Never add the service-role key here.
 */
export const DEFAULT_SUPABASE_URL = "https://blnfllwfkvfnpyyeyuao.supabase.co";

export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4Rz2NY4IWM9h79Xyu0o6Ew_WpcLu2AC";

/**
 * Legacy Supabase project hosts that have been permanently decommissioned (DNS ENOTFOUND).
 * Hosted CI/CD or preview environments (e.g. Lovable Cloud / GitHub deploys) may still inject
 * stale VITE_SUPABASE_URL values pointing to these dead hosts; reject them automatically.
 */
export const RETIRED_SUPABASE_HOSTS = new Set<string>([
  "rzsybirgoxwrxsnnowvx.supabase.co",
  "rdvelndwxluuxryehlds.supabase.co",
]);

const RETIRED_SUPABASE_KEYS = new Set<string>([
  "sb_publishable_RxvBYtaVZGEeULOQzMFQ2w_3zUcrf6_",
]);

const PLACEHOLDER_HOST_PATTERN = /(your[-_ ]?project|example|placeholder|replace[-_ ]?me)/i;

export function isRetiredSupabaseUrl(url: string | undefined | null): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return RETIRED_SUPABASE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isUsableCustomSupabaseUrl(url: string | undefined | null): boolean {
  const trimmed = url?.trim();
  if (!trimmed || PLACEHOLDER_HOST_PATTERN.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (RETIRED_SUPABASE_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    const isLocal = ["localhost", "127.0.0.1"].includes(parsed.hostname);
    return parsed.protocol === "https:" || isLocal;
  } catch {
    return false;
  }
}

export function resolveSupabasePublicConfig(
  envUrl?: string | null,
  envPublishableKey?: string | null,
): { url: string; publishableKey: string; fellBackFromRetired: boolean } {
  const trimmedUrl = envUrl?.trim();
  const trimmedKey = envPublishableKey?.trim();

  if (!trimmedUrl || isRetiredSupabaseUrl(trimmedUrl) || !isUsableCustomSupabaseUrl(trimmedUrl)) {
    return {
      url: DEFAULT_SUPABASE_URL,
      publishableKey: DEFAULT_SUPABASE_PUBLISHABLE_KEY,
      fellBackFromRetired: isRetiredSupabaseUrl(trimmedUrl),
    };
  }

  const forbiddenSecretPrefix = ["sb", "secret", ""].join("_");
  const keyIsRetiredOrInvalid =
    !trimmedKey ||
    RETIRED_SUPABASE_KEYS.has(trimmedKey) ||
    PLACEHOLDER_HOST_PATTERN.test(trimmedKey) ||
    trimmedKey.toLowerCase().startsWith(forbiddenSecretPrefix) ||
    /service[_-]?role/i.test(trimmedKey);

  // If URL matches our active default project but key is missing/retired, pair with matching default key.
  const normalizedDefaultHost = new URL(DEFAULT_SUPABASE_URL).hostname.toLowerCase();
  const targetHost = new URL(trimmedUrl).hostname.toLowerCase();

  if (keyIsRetiredOrInvalid) {
    if (targetHost === normalizedDefaultHost) {
      return {
        url: DEFAULT_SUPABASE_URL,
        publishableKey: DEFAULT_SUPABASE_PUBLISHABLE_KEY,
        fellBackFromRetired: false,
      };
    }
    return {
      url: DEFAULT_SUPABASE_URL,
      publishableKey: DEFAULT_SUPABASE_PUBLISHABLE_KEY,
      fellBackFromRetired: true,
    };
  }

  return {
    url: trimmedUrl,
    publishableKey: trimmedKey,
    fellBackFromRetired: false,
  };
}
