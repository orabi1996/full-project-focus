import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { RouteGuard } from "../../../components/auth/RouteGuard";
import { useApp } from "../../../lib/context/AppContext";

const EmployeesView = lazy(() =>
  import("../../../components/employees/EmployeesView").then((m) => ({
    default: m.EmployeesView,
  })),
);

const ManagerTeamDirectoryView = lazy(() =>
  import("../../../components/employees/ManagerTeamDirectoryView").then((m) => ({
    default: m.ManagerTeamDirectoryView,
  })),
);

export const Route = createFileRoute("/_authenticated/employees/")({
  head: () => ({
    meta: [{ title: "سجل وملفات الموظفين | Focus HRMS — MadarX ERP" }],
  }),
  component: EmployeesRoute,
});

function EmployeesRoute() {
  const { currentRole } = useApp();

  if (currentRole === "line_manager") {
    return (
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جاري تحميل دليل فريقك المباشر…
          </div>
        }
      >
        <ManagerTeamDirectoryView />
      </Suspense>
    );
  }

  return (
    <RouteGuard moduleId="employees" moduleNameAr="سجل وملفات الموظفين">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جاري تحميل سجل الموظفين…
          </div>
        }
      >
        <EmployeesView />
      </Suspense>
    </RouteGuard>
  );
}
