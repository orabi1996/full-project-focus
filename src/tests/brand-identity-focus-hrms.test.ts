import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BRAND_IDENTITY } from "../components/common/app-logo.constants";
import { AppLogo } from "../components/common/AppLogo";

function readWorkspace(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), "utf8");
}

describe("Official Brand Architecture — Focus HRMS (HR System) under مدار إكس ERP / MadarX ERP (Parent Company)", () => {
  it("exports accurate dual-brand constants in BRAND_IDENTITY", () => {
    expect(BRAND_IDENTITY.productNameEn).toBe("Focus HRMS");
    expect(BRAND_IDENTITY.parentCompanyEn).toBe("MadarX ERP");
    expect(BRAND_IDENTITY.parentCompanyAr).toBe("مدار إكس ERP");
    expect(BRAND_IDENTITY.poweredByAr).toContain("مدار إكس ERP");
  });

  it("renders AppLogo full lockup with Focus HRMS primary wordmark and مدار إكس ERP / MadarX ERP endorsement", () => {
    const html = renderToStaticMarkup(React.createElement(AppLogo, { variant: "full", height: 40 }));
    expect(html).toContain('data-testid="app-logo-full"');
    expect(html).toContain("<svg");
    expect(html).toContain("Focus");
    expect(html).toContain("HRMS");
    expect(html).toContain("مدار إكس ERP");
    expect(html).toContain("MadarX ERP");
  });

  it("renders AppLogo compact mark variant with crisp Focus HRMS SVG emblem", () => {
    const html = renderToStaticMarkup(React.createElement(AppLogo, { variant: "mark" }));
    expect(html).toContain('data-testid="app-logo-mark"');
    expect(html).toContain("<svg");
    expect(html).toContain("Focus HRMS");
    expect(html).toContain("MadarX ERP");
  });

  it("renders pure Focus HRMS identity inside the HR module (mode='hr') and across internal HR screens", () => {
    const hrLogoHtml = renderToStaticMarkup(
      React.createElement(AppLogo, { variant: "full", mode: "hr", height: 32 }),
    );
    expect(hrLogoHtml).toContain("Focus");
    expect(hrLogoHtml).toContain("HRMS");
    expect(hrLogoHtml).toContain("إدارة الموارد البشرية");

    const compSrc = readWorkspace("src/components/compensation/CompensationView.tsx");
    const pdplSrc = readWorkspace("src/components/compliance/PdplPrivacyPanel.tsx");
    const engagementSrc = readWorkspace("src/components/engagement/EngagementView.tsx");
    const reportsSrc = readWorkspace("src/components/reports/ReportsView.tsx");
    const docsSrc = readWorkspace("src/components/documents/DocumentVaultView.tsx");
    const cmdSrc = readWorkspace("src/components/layout/CommandPalette.tsx");

    expect(compSrc).toContain("Focus HRMS");
    expect(pdplSrc).toContain("Focus HRMS");
    expect(engagementSrc).toContain("Focus HRMS");
    expect(reportsSrc).toContain("Focus HRMS");
    expect(docsSrc).toContain("FOCUS HRMS");
    expect(cmdSrc).toContain("Focus HRMS");
  });

  it("reflects Focus HRMS + مدار إكس ERP across root head, login, sidebar, layout footer, AI Copilot, and PDF printouts", () => {
    const rootSrc = readWorkspace("src/routes/__root.tsx");
    const loginRouteSrc = readWorkspace("src/routes/login.tsx");
    const loginPageSrc = readWorkspace("src/components/auth/LoginPage.tsx");
    const sidebarSrc = readWorkspace("src/components/layout/AppSidebar.tsx");
    const layoutSrc = readWorkspace("src/components/layout/AppLayout.tsx");
    const aiSrc = readWorkspace("src/components/ai/AICopilotView.tsx");
    const pdfSrc = readWorkspace("src/lib/utils/arabic-report-pdf.ts");
    const manifest = JSON.parse(readWorkspace("public/manifest.webmanifest")) as {
      name: string;
      short_name: string;
      description: string;
    };

    expect(rootSrc).toContain("Focus HRMS");
    expect(rootSrc).toContain("مدار إكس ERP");
    expect(loginRouteSrc).toContain("Focus HRMS — MadarX ERP");
    expect(loginPageSrc).toContain("Focus HRMS");
    expect(loginPageSrc).toContain("مدار إكس ERP");
    expect(sidebarSrc).toContain("Focus HRMS");
    expect(sidebarSrc).toContain("مدار إكس ERP");
    expect(layoutSrc).toContain("Focus HRMS");
    expect(layoutSrc).toContain("مدار إكس ERP");
    expect(aiSrc).toContain("Focus HRMS");
    expect(aiSrc).toContain("مدار إكس ERP");
    expect(pdfSrc).toContain("Focus");
    expect(pdfSrc).toContain("MadarX ERP");
    expect(manifest.short_name).toBe("Focus HRMS");
    expect(manifest.name).toContain("Focus HRMS");
    expect(manifest.name).toContain("مدار إكس ERP");
  });
});
