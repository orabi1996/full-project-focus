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
      { title: "تحديث البيانات — استيراد الموظفين | Focus HRMS — MadarX ERP" },
      { name: "description", content: "إضافة الموظفين دفعة واحدة من ملف إكسل." },
    ],
  }),
  component: DataUpdateRoute,
});

function DataUpdateRoute() {
  return (
    <RouteGuard moduleId="data_update" moduleNameAr="تحديث البيانات">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جاري تحميل أداة استيراد وتحديث البيانات…
          </div>
        }
      >
        <EmployeeExcelImport />
      </Suspense>
    </RouteGuard>
  );
}
