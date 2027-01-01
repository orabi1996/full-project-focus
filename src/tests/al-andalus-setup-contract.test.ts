import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canAccessModule, canAccessSetup, canManageModule } from "../lib/auth/permissions";
import { MODULE_ROUTE_MAP, LEGACY_HASH_MAP, getLegacyHashRedirect } from "../lib/router/legacy-hash";
import { ar } from "../lib/translations/ar";
import { en } from "../lib/translations/en";

describe("Prompt 11 — Al-Andalus Company Setup & Governance Contract", () => {
  it("allows only authorized roles to access and manage all setup/configuration modules", () => {
    const setupModules = [
      "setup",
      "basic_data_setup",
      "regulations_setup",
      "organization",
      "rbac",
      "integrations",
      "data_update",
      "onboarding",
      "probation",
    ];

    for (const mod of setupModules) {
      expect(canAccessModule("employee", mod), `employee must not access ${mod}`).toBe(false);
      expect(canManageModule("employee", mod), `employee must not manage ${mod}`).toBe(false);
    }

    expect(canAccessModule("super_admin", "setup")).toBe(true);
    expect(canAccessModule("hr_manager", "setup")).toBe(true);
    expect(canAccessModule("attendance_officer", "setup")).toBe(false);
    expect(canAccessModule("payroll_officer", "setup")).toBe(false);
    expect(canAccessModule("auditor", "setup")).toBe(false);

    expect(canManageModule("super_admin", "setup")).toBe(true);
    expect(canManageModule("hr_manager", "setup")).toBe(true);

    expect(canAccessSetup("super_admin")).toBe(true);
    expect(canAccessSetup("hr_manager")).toBe(true);
    expect(canAccessSetup("employee")).toBe(false);
    expect(canAccessSetup("line_manager")).toBe(false);
    expect(canAccessSetup("payroll_officer")).toBe(false);
    expect(canAccessSetup("attendance_officer")).toBe(false);
    expect(canAccessSetup("auditor")).toBe(false);
  });

  it("gates CentralizedSetupRedirectBanner and setup routes strictly against employee access", () => {
    const bannerSrc = readFileSync(
      new URL("../components/setup/CentralizedSetupRedirectBanner.tsx", import.meta.url),
      "utf8",
    );
    expect(bannerSrc).toContain("canAccessSetup(currentRole)");

    const guardedRoutes = [
      "../routes/_authenticated/setup.tsx",
      "../routes/_authenticated/basic-data-setup.tsx",
      "../routes/_authenticated/regulations-setup.tsx",
      "../routes/_authenticated/onboarding.tsx",
      "../routes/_authenticated/data-update.tsx",
    ];
    for (const relPath of guardedRoutes) {
      const routeSrc = readFileSync(new URL(relPath, import.meta.url), "utf8");
      expect(routeSrc, `${relPath} must wrap component with RouteGuard`).toContain("<RouteGuard");
    }
  });

  it("configures routing maps and legacy hash redirect for /setup", () => {
    expect(MODULE_ROUTE_MAP["setup"]).toBe("/setup");
    expect(LEGACY_HASH_MAP["#setup"]).toBe("/setup");
    expect(getLegacyHashRedirect("#setup")).toBe("/setup");
  });

  it("provides Arabic and English translations for system setup", () => {
    expect(ar.nav.setup).toBe("تهيئة النظام");
    expect(en.nav.setup).toBe("System Setup");
  });
});
