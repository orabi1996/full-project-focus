import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { RouteGuard } from "../../components/auth/RouteGuard";
import {
  isValidBasicDataScreen,
  type BasicDataScreenId,
} from "../../lib/domains/setup/basic-data-setup-store";

const BasicDataSetupCenter = lazy(() =>
  import("../../components/setup/BasicDataSetupCenter").then((m) => ({
    default: m.BasicDataSetupCenter,
  })),
);

export const Route = createFileRoute("/_authenticated/basic-data-setup")({
  head: () => ({
    meta: [{ title: "إعدادات النظام — تهيئة البيانات الأساسية | Focus HRMS — MadarX ERP" }],
  }),
  component: BasicDataSetupRoute,
});

function BasicDataSetupRoute() {
  const [activeScreen, setActiveScreen] = useState<BasicDataScreenId>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const param = params.get("screen");
      if (isValidBasicDataScreen(param)) {
        return param;
      }
    }
    return "general_program_settings";
  });

  const handleSelectScreen = (screen: BasicDataScreenId) => {
    setActiveScreen(screen);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("screen", screen);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <RouteGuard moduleId="basic_data_setup" moduleNameAr="إعدادات النظام — تهيئة البيانات الأساسية">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جارٍ تحميل إعدادات النظام وتهيئة البيانات الأساسية…
          </div>
        }
      >
        <BasicDataSetupCenter
          activeScreen={activeScreen}
          onSelectScreen={handleSelectScreen}
        />
      </Suspense>
    </RouteGuard>
  );
}
