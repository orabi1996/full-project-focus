import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MANDATORY_LAUNCH_STEPS,
  SETUP_HUBS,
  VALID_SETUP_TABS,
  evaluateSetupSectionStatuses,
  getAdjacentSetupHub,
  getHubForTab,
  getHubStatusSummary,
} from "../lib/domains/setup/settings-catalog";

const setupDashboardSource = readFileSync(
  resolve(process.cwd(), "src/components/setup/SetupDashboard.tsx"),
  "utf8",
);

describe("Sprint 11 — System Setup 6-Hub Master Restructuring", () => {
  it("groups all 19 setup tabs into exactly 6 clean Hubs with zero orphans and zero duplicates", () => {
    expect(SETUP_HUBS).toHaveLength(6);
    expect(MANDATORY_LAUNCH_STEPS).toEqual(["company", "org", "shifts", "leaves"]);

    const coveredTabs = SETUP_HUBS.flatMap((h) => h.tabs);
    expect(coveredTabs).toHaveLength(VALID_SETUP_TABS.length);
    expect(new Set(coveredTabs).size).toBe(VALID_SETUP_TABS.length);

    for (const tab of VALID_SETUP_TABS) {
      expect(coveredTabs).toContain(tab);
    }
  });

  it("maps deep-linked tabs accurately to their parent Hub via getHubForTab", () => {
    expect(getHubForTab("overview").id).toBe("launch_hub");
    expect(getHubForTab("company").id).toBe("org_hub");
    expect(getHubForTab("org").id).toBe("org_hub");
    expect(getHubForTab("shifts").id).toBe("time_hub");
    expect(getHubForTab("attendance_policy").id).toBe("time_hub");
    expect(getHubForTab("leaves").id).toBe("time_hub");
    expect(getHubForTab("payroll_statutory").id).toBe("finance_hub");
    expect(getHubForTab("compensation_setup").id).toBe("finance_hub");
    expect(getHubForTab("expenses_setup").id).toBe("finance_hub");
    expect(getHubForTab("recruitment_setup").id).toBe("talent_hub");
    expect(getHubForTab("users").id).toBe("governance_hub");
    expect(getHubForTab("subscription_plan").id).toBe("governance_hub");
  });

  it("steps cleanly between adjacent Hubs via getAdjacentSetupHub", () => {
    const first = getAdjacentSetupHub("launch_hub");
    expect(first.prev).toBeNull();
    expect(first.next?.id).toBe("org_hub");
    expect(first.hubIndex).toBe(1);
    expect(first.totalHubs).toBe(6);

    const middle = getAdjacentSetupHub("time_hub");
    expect(middle.prev?.id).toBe("org_hub");
    expect(middle.next?.id).toBe("finance_hub");
    expect(middle.hubIndex).toBe(3);

    const last = getAdjacentSetupHub("governance_hub");
    expect(last.prev?.id).toBe("talent_hub");
    expect(last.next).toBeNull();
    expect(last.hubIndex).toBe(6);
  });

  it("summarizes Hub readiness status accurately via getHubStatusSummary", () => {
    const { statusMap } = evaluateSetupSectionStatuses({
      company: null,
      orgUnits: [],
      workLocations: [],
      costCenters: [],
      jobPositions: [],
      shifts: [],
      leaveTypes: [],
    });

    const orgSummary = getHubStatusSummary("org_hub", statusMap);
    expect(orgSummary.totalTabs).toBe(2);
    expect(orgSummary.needsSetupCount).toBe(2);
    expect(orgSummary.configuredCount).toBe(0);

    const timeSummary = getHubStatusSummary("time_hub", statusMap);
    expect(timeSummary.totalTabs).toBe(3);
    expect(timeSummary.needsSetupCount).toBe(2);
  });

  it("renders the full-width 6-Hub horizontal nav (no double sidebar), hides SetupProgressBanner on /setup, and displays 4-Step Mandatory Roadmap", () => {
    const bannerSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/SetupProgressBanner.tsx"),
      "utf8",
    );
    expect(bannerSource).toContain('pathname === "/setup"');
    expect(setupDashboardSource).not.toContain("lg:col-span-3");
    expect(setupDashboardSource).toContain("lg:grid-cols-6");
    expect(setupDashboardSource).toContain("xl:grid-cols-4");
    expect(setupDashboardSource).toContain('data-testid={`setup-hub-nav-${hub.id}`}');
    expect(setupDashboardSource).toContain('data-testid="mandatory-launch-roadmap"');
    expect(setupDashboardSource).toContain('data-testid="unified-hubs-directory"');
    expect(setupDashboardSource).toContain('data-testid="hub-subtabs-bar"');
    expect(setupDashboardSource).toContain("مسار التأسيس الإلزامي للانطلاق (4 خطوات فقط)");
    expect(setupDashboardSource).toContain("المراكز الموحّدة لإعدادات النظام (5 مراكز)");
    expect(setupDashboardSource).toContain("<GuidedSystemSetupWizard");
  });
});
