import type { ErrorComponentProps } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { MaterialDesignProvider } from "../lib/theme/MaterialDesignProvider";
import { AuthProvider } from "../lib/auth/AuthContext";
import { AppMotion } from "../lib/theme/AppMotion";
import { Toaster } from "sonner";

function NotFoundComponent() {
  return (
    <div role="alert" className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-primary">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          الصفحة غير موجودة | Page not found
        </h2>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          الصفحة التي تبحث عنها غير موجودة أو تم نقل مسارها إلى عنوان آخر في المنظومة.
        </p>
        <div className="mt-6">
          <Link
            to="/dashboard"
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer"
          >
            العودة للوحة المؤشرات الرئيسية
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const err = error as Error;
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  const handleFullReset = () => {
    try {
      if (typeof window !== "undefined") {
        window.location.hash = "";
        window.location.href = "/";
      }
    } catch {
      router.invalidate();
      reset();
    }
  };

  return (
    <div role="alert" className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          تعذر تحميل هذه الصفحة
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          حدث خطأ غير متوقع أثناء عرض الشاشة. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.
        </p>
        {import.meta.env.DEV && err?.message && (
          <div className="mt-3 p-3 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-mono text-start overflow-auto max-h-32">
            {err.message}
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            إعادة المحاولة
          </button>
          <button type="button"
            onClick={handleFullReset}
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            العودة للرئيسية
          </button>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#0f172a" },
      { title: "Focus HRMS | نظام إدارة الموارد البشرية — مدار إكس ERP (MadarX ERP)" },
      {
        name: "description",
        content:
          "نظام Focus HRMS لإدارة رأس المال البشري والموظفين والحضور والرواتب والخدمات الذاتية — إحدى منظومات شركة مدار إكس ERP (MadarX ERP)",
      },
      { name: "author", content: "MadarX ERP — Focus HRMS" },
      { property: "og:title", content: "Focus HRMS | مدار إكس ERP" },
      { property: "og:description", content: "نظام Focus HRMS لإدارة رأس المال البشري — إحدى منظومات شركة مدار إكس ERP" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      {
        rel: "preconnect",
        href: "https://fonts.googleapis.com",
      },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Alexandria:wght@100..900&family=Cairo:wght@400;500;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body className="material-app-shell">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const registerServiceWorker = () => {
      try {
        void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
          // Non-fatal: SW registration can be blocked in private/restricted browsers
        });
      } catch {
        // Ignore registration errors in unsupported environments
      }
    };

    if (document.readyState === "complete") {
      registerServiceWorker();
      return undefined;
    }

    window.addEventListener("load", registerServiceWorker, { once: true });
    return () => window.removeEventListener("load", registerServiceWorker);
  }, []);

  return (
    <MaterialDesignProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
          <AppMotion />
          <Outlet />
          <Toaster position="top-center" richColors dir="rtl" />
        </AuthProvider>
      </QueryClientProvider>
    </MaterialDesignProvider>
  );
}
