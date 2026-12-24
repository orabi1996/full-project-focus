import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { RouteGuard } from "../../components/auth/RouteGuard";
import {
  isValidRegulationScreen,
  type RegulationScreenId,
} from "../../lib/domains/setup/basic-data-setup-store";

const RegulationsSetupCenter = lazy(() =>
  import("../../components/setup/RegulationsSetupCenter").then((m) => ({
    default: m.RegulationsSetupCenter,
  })),
);

export const Route = createFileRoute("/_authenticated/regulations-setup")({
  head: () => ({
    meta: [{ title: "تهيئة اللوائح | Focus HRMS — MadarX ERP" }],
  }),
  component: RegulationsSetupRoute,
});

function RegulationsSetupRoute() {
  const [activeScreen, setActiveScreen] = useState<RegulationScreenId>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const param = params.get("screen");
      if (isValidRegulationScreen(param)) {
        return param;
      }
    }
    return "earnings_regulation";
  });

  const handleSelectScreen = (screen: RegulationScreenId) => {
    setActiveScreen(screen);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("screen", screen);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <RouteGuard moduleId="regulations_setup" moduleNameAr="تهيئة اللوائح">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جارٍ تحميل تهيئة اللوائح…
          </div>
        }
      >
        <RegulationsSetupCenter
          activeScreen={activeScreen}
          onSelectScreen={handleSelectScreen}
        />
      </Suspense>
    </RouteGuard>
  );
}
