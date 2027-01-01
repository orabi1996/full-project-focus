import { createFileRoute, Navigate } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { RouteGuard } from "../../components/auth/RouteGuard";
import { useApp } from "../../lib/context/AppContext";

const LeavesView = lazy(() =>
  import("../../components/leaves/LeavesView").then((m) => ({
    default: m.LeavesView,
  })),
);

export const Route = createFileRoute("/_authenticated/leaves")({
  head: () => ({
    meta: [{ title: "إدارة الإجازات والعطلات | Focus HRMS — MadarX ERP" }],
  }),
  component: LeavesRoute,
});

function LeavesRoute() {
  const { currentRole } = useApp();
  if (currentRole === "employee") {
    return <Navigate to={"/workflows" as any} search={{ tab: "leaves" } as any} replace />;
  }

  return (
    <RouteGuard moduleId="leaves" moduleNameAr="إدارة الإجازات">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جاري تحميل شاشة الإجازات…
          </div>
        }
      >
        <LeavesView />
      </Suspense>
    </RouteGuard>
  );
}
