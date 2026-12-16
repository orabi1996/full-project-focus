// MadarX HRMS Progressive Web App Service Worker
// Strategy: Network-first for static shell assets; strictly bypass live API/Auth/Supabase traffic.

const CACHE_NAME = "madarx-pwa-v1";
const STATIC_SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/favicon.png",
  "/madarx-mark.png",
];

const STATIC_ASSET_PATTERN =
  /\.(?:js|mjs|css|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|webmanifest)$/i;

const BYPASS_PATH_PREFIXES = [
  "/api/",
  "/auth/",
  "/rest/v1/",
  "/rpc/",
  "/storage/v1/",
  "/realtime/v1/",
  "/functions/v1/",
];

function shouldBypassRequest(request) {
  // Never intercept non-GET requests (POST/PUT/PATCH/DELETE mutations)
  if (request.method !== "GET") {
    return true;
  }

  // Respect explicit no-store / authenticated requests
  if (request.cache === "no-store" || request.headers.has("authorization")) {
    return true;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return true;
  }

  // Only handle http(s) same-origin requests; skip Supabase and external APIs completely
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return true;
  }

  if (url.origin !== self.location.origin) {
    return true;
  }

  if (url.hostname.includes("supabase")) {
    return true;
  }

  for (const prefix of BYPASS_PATH_PREFIXES) {
    if (url.pathname.startsWith(prefix)) {
      return true;
    }
  }

  return false;
}

function isCacheableShellRequest(request, url) {
  if (request.mode === "navigate") {
    return true;
  }
  return STATIC_ASSET_PATTERN.test(url.pathname);
}

function buildOfflineHtmlResponse() {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>MadarX HRMS — غير متصل بالإنترنت</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f8fafc;
        color: #0f172a;
        font-family: system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 420px;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 20px;
        padding: 28px 24px;
        box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06);
      }
      h1 { font-size: 1.15rem; margin: 0 0 10px; }
      p { font-size: 0.9rem; color: #475569; line-height: 1.7; margin: 0 0 20px; }
      button {
        background: #0f172a;
        color: #ffffff;
        border: 0;
        border-radius: 12px;
        padding: 10px 20px;
        font-size: 0.875rem;
        font-weight: 700;
        cursor: pointer;
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>لا يوجد اتصال بالإنترنت حالياً</h1>
      <p>تعذر الوصول إلى منظومة مدار إكس (MadarX HRMS). يرجى التحقق من اتصال الشبكة ثم إعادة المحاولة لضمان مزامنة بيانات الحضور والموارد البشرية بدقة.</p>
      <button type="button" onclick="window.location.reload()">إعادة المحاولة</button>
    </main>
  </body>
</html>`;

  return new Response(html, {
    status: 503,
    statusText: "Service Unavailable",
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_SHELL_ASSETS))
      .catch(() => {
        // Non-fatal: partial static shell precache should not block activation
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (shouldBypassRequest(request)) {
    return;
  }

  const url = new URL(request.url);
  if (!isCacheableShellRequest(request, url)) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.ok &&
          networkResponse.type === "basic"
        ) {
          const responseClone = networkResponse.clone();
          void caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, responseClone))
            .catch(() => {
              // Ignore quota/storage errors
            });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) {
          return cached;
        }

        if (request.mode === "navigate") {
          const fallbackShell =
            (await caches.match("/ess")) || (await caches.match("/"));
          if (fallbackShell) {
            return fallbackShell;
          }
          return buildOfflineHtmlResponse();
        }

        return new Response("", {
          status: 503,
          statusText: "Offline",
        });
      }),
  );
});
