import { createFileRoute, useLocation, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useMemo } from "react";
import { RouteGuard } from "../../components/auth/RouteGuard";
import { useApp } from "../../lib/context/AppContext";
import {
  resolveAuthorizedOperationScreen,
  type OperationHubScreenId,
} from "../../lib/domains/operations/operations-hub-config";

const OperationsHubCenter = lazy(() =>
  import("../../components/operations/OperationsHubCenter").then((m) => ({
    default: m.OperationsHubCenter,
  })),
);

export const Route = createFileRoute("/_authenticated/operations-hub")({
  head: () => ({
    meta: [{ title: "باقة العمليات التشغيلية | Focus HRMS — MadarX ERP" }],
  }),
  component: OperationsHubRoute,
});

function OperationsHubRoute() {
  const { currentRole } = useApp();
  const navigate = useNavigate();
  const searchStr = useLocation({ select: (l) => l.searchStr || "" });

  const requestedScreen = useMemo(() => {
    const params = new URLSearchParams(searchStr);
    return params.get("screen");
  }, [searchStr]);

  const { screen: authorizedScreen, deniedRequested } = useMemo(
    () => resolveAuthorizedOperationScreen(currentRole, requestedScreen),
    [currentRole, requestedScreen],
  );

  const handleSelectScreen = (nextScreen: OperationHubScreenId) => {
    void navigate({
      to: "/operations-hub" as any,
      search: { screen: nextScreen } as any,
      replace: false,
    });
  };

  return (
    <RouteGuard moduleId="operations_hub" moduleNameAr="باقة العمليات التشغيلية">
      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-muted-foreground">
            جارٍ تحميل باقة العمليات التشغيلية…
          </div>
        }
      >
        <OperationsHubCenter
          activeScreen={authorizedScreen || "leaves"}
          deniedRequested={deniedRequested}
          onSelectScreen={handleSelectScreen}
        />
      </Suspense>
    </RouteGuard>
  );
}
