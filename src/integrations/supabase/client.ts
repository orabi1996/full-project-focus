// Supabase browser/isomorphic client with resilient retired-host fallback.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import { brokeredPreviewStorage } from "./previewAuthStorage";
import {
  DEFAULT_SUPABASE_PUBLISHABLE_KEY,
  DEFAULT_SUPABASE_URL,
  resolveSupabasePublicConfig,
} from "./public-config";
import { assertValidSupabasePublicConfig } from "../../lib/config/runtime-config";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function readProcessEnv(name: string): string | undefined {
  if (typeof process === "undefined" || !process?.env) return undefined;
  return process.env[name];
}

function isNetworkFetchFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    error.name === "TypeError" ||
    msg.includes("failed to fetch") ||
    msg.includes("fetch failed") ||
    msg.includes("load failed") ||
    msg.includes("networkerror") ||
    msg.includes("enotfound") ||
    msg.includes("err_name_not_resolved")
  );
}

function rewriteSupabaseRequestUrl(input: RequestInfo | URL, fromOrigin: string, toOrigin: string): string | null {
  const rawUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.toString()
        : input instanceof Request
          ? input.url
          : "";
  if (!rawUrl || !rawUrl.startsWith(fromOrigin)) return null;
  return toOrigin + rawUrl.slice(fromOrigin.length);
}

function createSupabaseFetch(supabaseUrl: string, supabaseKey: string): typeof fetch {
  const configuredOrigin = new URL(supabaseUrl).origin;
  const defaultOrigin = new URL(DEFAULT_SUPABASE_URL).origin;
  const canFailoverToDefault =
    configuredOrigin !== defaultOrigin &&
    configuredOrigin.endsWith(".supabase.co");
  let failoverActive = false;

  const prepareHeaders = (
    input: RequestInfo | URL,
    init: RequestInit | undefined,
    activeKey: string,
    previousKey?: string,
  ): Headers => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    const authHeader = headers.get("Authorization");
    if (
      (isNewSupabaseApiKey(activeKey) && authHeader === `Bearer ${activeKey}`) ||
      (previousKey && authHeader === `Bearer ${previousKey}`)
    ) {
      headers.delete("Authorization");
    }

    headers.set("apikey", activeKey);
    return headers;
  };

  return async (input, init) => {
    if (failoverActive && canFailoverToDefault) {
      const rewritten = rewriteSupabaseRequestUrl(input, configuredOrigin, defaultOrigin);
      if (rewritten) {
        const headers = prepareHeaders(input, init, DEFAULT_SUPABASE_PUBLISHABLE_KEY, supabaseKey);
        return fetch(rewritten, { ...init, headers });
      }
    }

    const headers = prepareHeaders(input, init, supabaseKey);
    try {
      return await fetch(input, { ...init, headers });
    } catch (error) {
      if (canFailoverToDefault && isNetworkFetchFailure(error)) {
        const rewritten = rewriteSupabaseRequestUrl(input, configuredOrigin, defaultOrigin);
        if (rewritten) {
          const fallbackHeaders = prepareHeaders(
            input,
            init,
            DEFAULT_SUPABASE_PUBLISHABLE_KEY,
            supabaseKey,
          );
          const response = await fetch(rewritten, { ...init, headers: fallbackHeaders });
          failoverActive = true;
          return response;
        }
      }
      throw error;
    }
  };
}

function createSupabaseClient() {
  // Use import.meta.env for client-side (Vite build-time replacement)
  // Fall back to process.env for SSR (guarded for pure browser environments)
  const rawUrl = import.meta.env["VITE_SUPABASE_URL"] || readProcessEnv("SUPABASE_URL");
  const rawKey =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] || readProcessEnv("SUPABASE_PUBLISHABLE_KEY");

  const { url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY } =
    resolveSupabasePublicConfig(rawUrl, rawKey);

  assertValidSupabasePublicConfig({
    url: SUPABASE_URL,
    publishableKey: SUPABASE_PUBLISHABLE_KEY,
  });

  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY),
    },
    auth: {
      storage: brokeredPreviewStorage(),
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

let _supabase: ReturnType<typeof createSupabaseClient> | undefined;

export const supabase = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(target, prop, receiver) {
    if (prop in target) {
      return Reflect.get(target, prop, receiver);
    }
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.get(_supabase, prop, receiver);
  },
  set(target, prop, value) {
    if (!_supabase) _supabase = createSupabaseClient();
    Reflect.set(_supabase, prop, value);
    return Reflect.set(target, prop, value);
  },
  has(target, prop) {
    if (prop in target) return true;
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.has(_supabase, prop);
  },
  getOwnPropertyDescriptor(target, prop) {
    if (prop in target) {
      return Reflect.getOwnPropertyDescriptor(target, prop);
    }
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.getOwnPropertyDescriptor(_supabase, prop);
  },
});
