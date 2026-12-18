import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { RouteGuard } from "../../components/auth/RouteGuard";

const EmployeeExcelImport = lazy(() =>
  import("../../components/data-update/EmployeeExcelImport").then((m) => ({
    default: m.EmployeeExcelImport,
  })),
);

export const Route = createFileRoute("/_authenticated/data-update")({
  head: () => ({
    meta: [
      { title: "استيراد / رفع البيانات عن طريق شيت إكسيل | Focus HRMS — MadarX ERP" },
      { name: "description", content: "استيراد ورفع وتحديث البيانات دفعة واحدة عن طريق شيت إكسيل." },
    ],
  }),
  component: DataUpdateRoute,
});

function DataUpdateRoute() {
  return (
    <RouteGuard moduleId="data_update" moduleNameAr="استيراد / رفع البيانات عن طريق شيت إكسيل">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جاري تحميل شاشة استيراد ورفع البيانات عن طريق شيت إكسيل…
          </div>
        }
      >
        <EmployeeExcelImport />
      </Suspense>
    </RouteGuard>
  );
}
