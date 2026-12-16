// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 7 — ATTENDANCE CLOSE PIPELINE, REAL CONNECTOR CONFIG PERSISTENCE &
// SAUDI GOV COMMERCIAL LAUNCH READINESS CENTER VERIFICATION SUITE
// src/tests/sprint7-attendance-integrations-readiness.test.ts
// ============================================================================

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  AttendanceClosePipelineBar,
  evaluateAttendancePayrollReadiness,
  type AttendanceClosePipelineBarProps,
} from "../components/attendance/AttendanceClosePipelineBar";
import {
  buildConnectorConfigSavePayload,
  redactSecretsFromText,
  sanitizeConnectorConfiguration,
} from "../lib/data/integrations-repository";
import {
  SAUDI_CORE_CONNECTOR_SPECS,
  SAUDI_RECOMMENDATION_PRIORITY,
  SaudiGovLaunchReadinessPanel,
  computeSaudiCommercialReadiness,
  type SaudiCoreConnectorType,
} from "../components/integrations/SaudiGovLaunchReadinessPanel";
import { SAUDI_BANK_WPS_TEMPLATES } from "../lib/utils/export-helpers";
import type { ConnectorStatus, IntegrationConnector } from "../lib/domains/integrations";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const attendanceViewSource = readSource("src/components/attendance/AttendanceView.tsx");
const integrationsRepoSource = readSource("src/lib/data/integrations-repository.ts");
const integrationsViewSource = readSource("src/components/integrations/IntegrationsView.tsx");

function makePipelineProps(
  overrides: Partial<AttendanceClosePipelineBarProps> = {},
): AttendanceClosePipelineBarProps {
  return {
    activeTab: "timesheet",
    totalRecords: 24,
    pendingCorrectionsCount: 0,
    pendingOvertimeCount: 0,
    unresolvedExceptionsCount: 0,
    hasLockedPeriod: false,
    currentPeriodLabel: "دورة 12 / 2026",
    canManageAttendance: true,
    onSelectTab: vi.fn(),
    onProceedToPayroll: vi.fn(),
    ...overrides,
  };
}

function makeSaudiConnector(
  connectorType: SaudiCoreConnectorType,
  status: ConnectorStatus = "not_configured",
  configuration: Record<string, unknown> = {},
): IntegrationConnector {
  const spec = SAUDI_CORE_CONNECTOR_SPECS.find((s) => s.connectorType === connectorType);
  if (!spec) {
    throw new Error(`Unknown Saudi core connector type: ${connectorType}`);
  }
  const category =
    connectorType === "wps_sif"
      ? "bank_payments"
      : connectorType === "gosi" || connectorType === "mudad"
        ? "gov_payroll"
        : "gov_hr";

  return {
    id: `conn-${connectorType}`,
    companyId: "comp-sa-01",
    connectorType,
    providerCode: spec.providerCode,
    nameAr: spec.nameAr,
    nameEn: spec.nameEn,
    category,
    status,
    enabled: status === "connected" || status === "configured",
    configuration,
    healthSummary: { adapter_ready: true },
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
  };
}

function makeAllSaudiConnectors(
  statusMap: Partial<Record<SaudiCoreConnectorType, ConnectorStatus>> = {},
): IntegrationConnector[] {
  return SAUDI_CORE_CONNECTOR_SPECS.map((spec) => {
    const status = statusMap[spec.connectorType] ?? "not_configured";
    const config =
      status === "connected" || status === "configured"
        ? spec.connectorType === "wps_sif"
          ? { mol_office_code: "01", employer_bank_code: "RJHI" }
          : { establishment_id: "7001234567", api_key: "ksa_live_key_9988" }
        : {};
    return makeSaudiConnector(spec.connectorType, status, config);
  });
}

// ============================================================================
// 1. ATTENDANCE-TO-PAYROLL READINESS ENGINE (evaluateAttendancePayrollReadiness)
// ============================================================================
describe("1. Attendance-to-Payroll Readiness Engine (evaluateAttendancePayrollReadiness)", () => {
  it("returns stage 0 (timesheet, isReadyForPayroll: false) when totalRecords === 0", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 0,
      pendingCorrectionsCount: 0,
      pendingOvertimeCount: 0,
      unresolvedExceptionsCount: 0,
      hasLockedPeriod: false,
    });

    expect(result.stageIndex).toBe(0);
    expect(result.nextTab).toBe("timesheet");
    expect(result.isReadyForPayroll).toBe(false);
    expect(result.totalBlockers).toBe(0);
    expect(result.nextActionLabel).toContain("سجل الدوام");
    expect(result.summaryText).toContain("لا توجد سجلات حضور");
  });

  it("stays at stage 0 when totalRecords === 0 even if hasLockedPeriod is true", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 0,
      pendingCorrectionsCount: 2,
      pendingOvertimeCount: 1,
      unresolvedExceptionsCount: 3,
      hasLockedPeriod: true,
    });

    expect(result.stageIndex).toBe(0);
    expect(result.nextTab).toBe("timesheet");
    expect(result.isReadyForPayroll).toBe(false);
    expect(result.totalBlockers).toBe(6);
  });

  it("returns stage 1 targeting 'corrections' when pendingCorrectionsCount > 0 (prioritized over exceptions)", () => {
    const bothResult = evaluateAttendancePayrollReadiness({
      totalRecords: 40,
      pendingCorrectionsCount: 3,
      pendingOvertimeCount: 2,
      unresolvedExceptionsCount: 4,
      hasLockedPeriod: false,
    });

    expect(bothResult.stageIndex).toBe(1);
    expect(bothResult.nextTab).toBe("corrections");
    expect(bothResult.isReadyForPayroll).toBe(false);
    expect(bothResult.totalBlockers).toBe(9);
    expect(bothResult.nextActionLabel).toContain("تصحيح البصمة");
    expect(bothResult.summaryText).toContain("3");
    expect(bothResult.summaryText).toContain("4");

    const correctionsOnly = evaluateAttendancePayrollReadiness({
      totalRecords: 40,
      pendingCorrectionsCount: 2,
      pendingOvertimeCount: 0,
      unresolvedExceptionsCount: 0,
      hasLockedPeriod: false,
    });
    expect(correctionsOnly.stageIndex).toBe(1);
    expect(correctionsOnly.nextTab).toBe("corrections");
    expect(correctionsOnly.isReadyForPayroll).toBe(false);
    expect(correctionsOnly.totalBlockers).toBe(2);
  });

  it("returns stage 1 targeting 'exceptions' when pendingCorrectionsCount === 0 and unresolvedExceptionsCount > 0", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 32,
      pendingCorrectionsCount: 0,
      pendingOvertimeCount: 5,
      unresolvedExceptionsCount: 3,
      hasLockedPeriod: false,
    });

    expect(result.stageIndex).toBe(1);
    expect(result.nextTab).toBe("exceptions");
    expect(result.isReadyForPayroll).toBe(false);
    expect(result.totalBlockers).toBe(8);
    expect(result.nextActionLabel).toContain("الاستثناءات");
    expect(result.summaryText).toContain("3");
  });

  it("returns stage 2 ('overtime') when corrections/exceptions are 0 and pendingOvertimeCount > 0", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 50,
      pendingCorrectionsCount: 0,
      pendingOvertimeCount: 4,
      unresolvedExceptionsCount: 0,
      hasLockedPeriod: false,
    });

    expect(result.stageIndex).toBe(2);
    expect(result.nextTab).toBe("overtime");
    expect(result.isReadyForPayroll).toBe(false);
    expect(result.totalBlockers).toBe(4);
    expect(result.nextActionLabel).toContain("العمل الإضافي");
    expect(result.summaryText).toContain("4");
  });

  it("returns stage 3 ('periods') when blockers are 0 and hasLockedPeriod is false", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 50,
      pendingCorrectionsCount: 0,
      pendingOvertimeCount: 0,
      unresolvedExceptionsCount: 0,
      hasLockedPeriod: false,
    });

    expect(result.stageIndex).toBe(3);
    expect(result.nextTab).toBe("periods");
    expect(result.isReadyForPayroll).toBe(false);
    expect(result.totalBlockers).toBe(0);
    expect(result.nextActionLabel).toContain("إقفال فترة الحضور");
  });

  it("returns stage 4 ('payroll', isReadyForPayroll: true) when blockers are 0 and hasLockedPeriod is true", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 50,
      pendingCorrectionsCount: 0,
      pendingOvertimeCount: 0,
      unresolvedExceptionsCount: 0,
      hasLockedPeriod: true,
    });

    expect(result.stageIndex).toBe(4);
    expect(result.nextTab).toBe("payroll");
    expect(result.isReadyForPayroll).toBe(true);
    expect(result.totalBlockers).toBe(0);
    expect(result.nextActionLabel).toContain("مسيّر الرواتب");
    expect(result.summaryText).toContain("جاهز للترحيل");
  });

  it("clamps negative or NaN counts safely to zero", () => {
    const result = evaluateAttendancePayrollReadiness({
      totalRecords: 12,
      pendingCorrectionsCount: -3,
      pendingOvertimeCount: Number.NaN,
      unresolvedExceptionsCount: -1,
      hasLockedPeriod: true,
    });

    expect(result.stageIndex).toBe(4);
    expect(result.totalBlockers).toBe(0);
    expect(result.isReadyForPayroll).toBe(true);
  });
});

// ============================================================================
// 2. AttendanceClosePipelineBar SSR & AttendanceView.tsx INTEGRATION
// ============================================================================
describe("2. AttendanceClosePipelineBar SSR & AttendanceView.tsx Integration", () => {
  it("renders attendance-close-pipeline with RTL dir, all 5 Arabic stage labels, badges, and CTAs", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AttendanceClosePipelineBar,
        makePipelineProps({
          totalRecords: 45,
          pendingCorrectionsCount: 2,
          unresolvedExceptionsCount: 3,
          pendingOvertimeCount: 4,
          hasLockedPeriod: false,
          currentPeriodLabel: "دورة 12 / 2026",
        }),
      ),
    );

    expect(html).toContain('data-testid="attendance-close-pipeline"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("دورة 12 / 2026");

    for (let idx = 0; idx < 5; idx += 1) {
      expect(html).toContain(`data-testid="attendance-pipeline-stage-${idx}"`);
    }

    // All 5 Arabic stage labels
    expect(html).toContain("الحضور والبصمة");
    expect(html).toContain("الاستثناءات والتصحيحات");
    expect(html).toContain("اعتماد الإضافي");
    expect(html).toContain("إقفال الفترة");
    expect(html).toContain("الترحيل للرواتب");

    // Required badges & CTA testids
    expect(html).toContain('data-testid="attendance-pipeline-exceptions-badge"');
    expect(html).toContain("5 معلق"); // 2 corrections + 3 exceptions
    expect(html).toContain('data-testid="attendance-pipeline-overtime-badge"');
    expect(html).toContain("4 بانتظار الاعتماد");
    expect(html).toContain('data-testid="attendance-pipeline-primary-cta"');
    expect(html).toContain('data-testid="attendance-go-to-payroll-btn"');
    expect(html).toContain("الانتقال لمسيّر الرواتب");

    // Stage 1 is current step
    expect(html).toMatch(/data-testid="attendance-pipeline-stage-1"[^>]*aria-current="step"/);
    expect(html).toContain("9 عناصر تتطلب معالجة");
  });

  it("renders payroll-ready state and stage 4 active when blockers are 0 and period is locked", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AttendanceClosePipelineBar,
        makePipelineProps({
          totalRecords: 60,
          pendingCorrectionsCount: 0,
          unresolvedExceptionsCount: 0,
          pendingOvertimeCount: 0,
          hasLockedPeriod: true,
        }),
      ),
    );

    expect(html).toContain('data-testid="attendance-pipeline-exceptions-badge"');
    expect(html).toContain('data-testid="attendance-pipeline-overtime-badge"');
    expect(html).toContain("0 معلق");
    expect(html).toContain("مقفلة وموثقة");
    expect(html).toContain("جاهز للترحيل إلى مسيّر الرواتب");
    expect(html).toContain("تشغيل مسيّر الرواتب الآن");
    expect(html).toMatch(/data-testid="attendance-pipeline-stage-4"[^>]*aria-current="step"/);
  });

  it("shows read-only advisory text when canManageAttendance is false and period is not ready", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        AttendanceClosePipelineBar,
        makePipelineProps({
          totalRecords: 18,
          pendingOvertimeCount: 2,
          canManageAttendance: false,
        }),
      ),
    );

    expect(html).toContain("متابعة الحالة للاطلاع");
    expect(html).toMatch(/data-testid="attendance-pipeline-stage-2"[^>]*aria-current="step"/);
  });

  it("verifies AttendanceView.tsx mounts AttendanceClosePipelineBar with real counts, /payroll handoff, and preserves all 7 tabs", () => {
    expect(attendanceViewSource).toContain("AttendanceClosePipelineBar");
    expect(attendanceViewSource).toContain('from "./AttendanceClosePipelineBar"');
    expect(attendanceViewSource).toMatch(
      /<AttendanceClosePipelineBar[\s\S]*activeTab=\{activeTab\}[\s\S]*totalRecords=\{effectiveRecords\.length\}[\s\S]*pendingCorrectionsCount=\{pendingCorrectionsCount\}[\s\S]*pendingOvertimeCount=\{pendingOvertimeCount\}[\s\S]*unresolvedExceptionsCount=\{attendanceSummary\.openExceptionsCount\}[\s\S]*hasLockedPeriod=\{hasLockedPeriod\}[\s\S]*onSelectTab=\{\(tab\) => setActiveTab\(tab\)\}[\s\S]*onProceedToPayroll=\{\(\) => navigate\(\{ to: "\/payroll" \}\)\}/,
    );

    // Regression guard: all 7 existing AttendanceView tabs remain intact
    const expectedTabs = [
      "timesheet",
      "biometric",
      "overtime",
      "corrections",
      "exceptions",
      "periods",
      "policies",
    ];
    for (const tab of expectedTabs) {
      expect(attendanceViewSource).toContain(`value="${tab}"`);
    }
  });
});

// ============================================================================
// 3. REAL CONNECTOR CONFIG PERSISTENCE & SECRET REDACTION (integrations-repository.ts)
// ============================================================================
describe("3. Real Connector Config Persistence & Secret Redaction (integrations-repository.ts)", () => {
  it("sanitizeConnectorConfiguration trims strings and strips empty, null, and undefined keys", () => {
    const cleaned = sanitizeConnectorConfiguration({
      establishment_id: "  7001234567  ",
      api_key: "   ",
      client_secret: "",
      endpoint: "  https://api.qiwa.sa/v1  ",
      null_field: null,
      undefined_field: undefined,
      sandbox_mode: false,
      batch_size_max: 500,
    });

    expect(cleaned).toEqual({
      establishment_id: "7001234567",
      endpoint: "https://api.qiwa.sa/v1",
      sandbox_mode: false,
      batch_size_max: 500,
    });
    expect("api_key" in cleaned).toBe(false);
    expect("client_secret" in cleaned).toBe(false);
    expect("null_field" in cleaned).toBe(false);
    expect("undefined_field" in cleaned).toBe(false);
  });

  it("redactSecretsFromText masks API keys, tokens, passwords, and secrets while preserving non-sensitive metadata", () => {
    const config = {
      establishment_id: "7009988776",
      api_key: "sk_live_qiwa_secret_987654",
      client_secret: "cs_gosi_topsecret_abc123",
      oauth_token: "tok_mudad_bearer_xyz999",
      sftp_password: "P@ssw0rd!2026",
      endpoint: "https://api.qiwa.sa/v1",
    };

    const rawText =
      "Auth failed for establishment 7009988776 using key sk_live_qiwa_secret_987654, secret cs_gosi_topsecret_abc123, token tok_mudad_bearer_xyz999, pwd P@ssw0rd!2026 at https://api.qiwa.sa/v1";
    const redacted = redactSecretsFromText(rawText, config);

    expect(redacted).not.toContain("sk_live_qiwa_secret_987654");
    expect(redacted).not.toContain("cs_gosi_topsecret_abc123");
    expect(redacted).not.toContain("tok_mudad_bearer_xyz999");
    expect(redacted).not.toContain("P@ssw0rd!2026");
    expect(redacted).toContain("••••••••");
    // Non-sensitive values stay readable
    expect(redacted).toContain("7009988776");
    expect(redacted).toContain("https://api.qiwa.sa/v1");
  });

  it("buildConnectorConfigSavePayload transitions valid config to 'configured' (NEVER 'connected') without leaking secrets", () => {
    const secretApiKey = "qiwa_prod_secret_key_xyz789";
    const payload = buildConnectorConfigSavePayload({
      connectorType: "qiwa",
      configuration: {
        establishment_id: "  7001234567 ",
        api_key: `  ${secretApiKey}  `,
        endpoint: "https://api.qiwa.sa/v1",
        sandbox_mode: false,
      },
      nowIso: "2026-12-16T12:00:00Z",
    });

    expect(payload.status).toBe("configured");
    expect(payload.status).not.toBe("connected");
    expect(payload.enabled).toBe(true);
    expect(payload.validation.isValid).toBe(true);
    expect(payload.validation.missingFields).toEqual([]);
    expect(payload.updatedAt).toBe("2026-12-16T12:00:00Z");
    expect(payload.configuration.establishment_id).toBe("7001234567");
    expect(payload.configuration.api_key).toBe(secretApiKey);

    // Health summary metadata must NEVER contain plaintext secrets
    expect(payload.healthSummary.credentials_present).toBe(true);
    expect(payload.healthSummary.configured_fields).toContain("establishment_id");
    expect(payload.healthSummary.configured_fields).not.toContain("api_key");
    expect(JSON.stringify(payload.healthSummary)).not.toContain(secretApiKey);
  });

  it("buildConnectorConfigSavePayload transitions incomplete or cleared config to 'not_configured' with non-empty missingFields", () => {
    // Partially cleared credentials (api_key blanked out)
    const partialPayload = buildConnectorConfigSavePayload({
      connectorType: "gosi",
      configuration: {
        establishment_id: "7001234567",
        api_key: "    ",
      },
    });

    expect(partialPayload.status).toBe("not_configured");
    expect(partialPayload.enabled).toBe(false);
    expect(partialPayload.validation.isValid).toBe(false);
    expect(partialPayload.validation.missingFields.length).toBeGreaterThan(0);
    expect(partialPayload.healthSummary.credentials_present).toBe(false);
    expect("api_key" in partialPayload.configuration).toBe(false);

    // Completely cleared credentials
    const clearedPayload = buildConnectorConfigSavePayload({
      connectorType: "qiwa",
      configuration: {
        establishment_id: "",
        api_key: "",
      },
    });
    expect(clearedPayload.status).toBe("not_configured");
    expect(clearedPayload.validation.missingFields).toHaveLength(2);
    expect(clearedPayload.healthSummary.missing_fields).toEqual(
      clearedPayload.validation.missingFields,
    );
  });

  it("verifies integrations-repository.ts scopes Supabase update by id & company_id and invalidates connectors + overview queries", () => {
    expect(integrationsRepoSource).toContain("export function useSaveConnectorConfigMutation()");
    expect(integrationsRepoSource).toMatch(
      /\.from\("integration_connectors"\)[\s\S]*?\.update\(\{[\s\S]*?configuration:\s*payload\.configuration,[\s\S]*?status:\s*payload\.status,[\s\S]*?enabled:\s*payload\.enabled,[\s\S]*?health_summary:\s*payload\.healthSummary,[\s\S]*?\}\)[\s\S]*?\.eq\("id",\s*connectorId\)[\s\S]*?\.eq\("company_id",\s*bootstrap\.company\.id\)/,
    );
    expect(integrationsRepoSource).toContain(
      "queryClient.invalidateQueries({ queryKey: integrationQueryKeys.connectors(companyId) })",
    );
    expect(integrationsRepoSource).toContain(
      "queryClient.invalidateQueries({ queryKey: integrationQueryKeys.overview(companyId) })",
    );
    expect(integrationsRepoSource).toContain(
      "queryClient.invalidateQueries({ queryKey: integrationQueryKeys.connector(result.connectorId) })",
    );
    expect(integrationsRepoSource).toContain(
      "throw new Error(redactSecretsFromText(rawErr, payload.configuration))",
    );
  });
});

// ============================================================================
// 4. SAUDI COMMERCIAL LAUNCH READINESS (computeSaudiCommercialReadiness + Panel)
// ============================================================================
describe("4. Saudi Commercial Launch Readiness (computeSaudiCommercialReadiness & SaudiGovLaunchReadinessPanel)", () => {
  it("computes truthful weighted scoring: 0% all not_configured, 12% for 1 configured + 4 not_configured, 100% all connected", () => {
    // 0% — all 5 not_configured
    const allPending = computeSaudiCommercialReadiness(makeAllSaudiConnectors());
    expect(allPending.overallPercent).toBe(0);
    expect(allPending.connectedCount).toBe(0);
    expect(allPending.configuredCount).toBe(0);
    expect(allPending.pendingCount).toBe(5);
    expect(allPending.totalCoreConnectors).toBe(5);
    expect(allPending.supportedSaudiBanksCount).toBe(7);

    // 12% — 1 configured (60) + 4 not_configured (0) => 60 / 500 = 12%
    const oneConfigured = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({ wps_sif: "configured" }),
    );
    expect(oneConfigured.overallPercent).toBe(12);
    expect(oneConfigured.connectedCount).toBe(0);
    expect(oneConfigured.configuredCount).toBe(1);
    expect(oneConfigured.pendingCount).toBe(4);

    // Mixed: 2 connected (200) + 1 configured (60) + 1 failed (0) + 1 not_configured (0) => 260 / 5 = 52%
    const mixed = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "configured",
        mudad: "failed",
        muqeem: "not_configured",
      }),
    );
    expect(mixed.overallPercent).toBe(52);
    expect(mixed.connectedCount).toBe(2);
    expect(mixed.configuredCount).toBe(1);
    expect(mixed.pendingCount).toBe(2);

    // 100% — all 5 connected => nextRecommendedConnector === null
    const allConnected = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "connected",
        mudad: "connected",
        muqeem: "connected",
      }),
    );
    expect(allConnected.overallPercent).toBe(100);
    expect(allConnected.connectedCount).toBe(5);
    expect(allConnected.configuredCount).toBe(0);
    expect(allConnected.pendingCount).toBe(0);
    expect(allConnected.nextRecommendedConnector).toBeNull();
  });

  it("enforces strict recommendation priority order: wps_sif -> gosi -> qiwa -> mudad -> muqeem -> null", () => {
    expect(SAUDI_RECOMMENDATION_PRIORITY).toEqual([
      "wps_sif",
      "gosi",
      "qiwa",
      "mudad",
      "muqeem",
    ]);

    // Step 0: none connected -> recommends wps_sif (even if wps_sif is configured, it still needs live test)
    const step0 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({ wps_sif: "configured" }),
    );
    expect(step0.nextRecommendedConnector?.connectorType).toBe("wps_sif");

    // Step 1: wps_sif connected -> recommends gosi
    const step1 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({ wps_sif: "connected" }),
    );
    expect(step1.nextRecommendedConnector?.connectorType).toBe("gosi");

    // Step 2: wps_sif + gosi connected -> recommends qiwa
    const step2 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({ wps_sif: "connected", gosi: "connected" }),
    );
    expect(step2.nextRecommendedConnector?.connectorType).toBe("qiwa");

    // Step 3: wps_sif + gosi + qiwa connected -> recommends mudad
    const step3 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "connected",
      }),
    );
    expect(step3.nextRecommendedConnector?.connectorType).toBe("mudad");

    // Step 4: wps_sif + gosi + qiwa + mudad connected -> recommends muqeem
    const step4 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "connected",
        mudad: "connected",
      }),
    );
    expect(step4.nextRecommendedConnector?.connectorType).toBe("muqeem");

    // Step 5: all 5 connected -> null
    const step5 = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "connected",
        mudad: "connected",
        muqeem: "connected",
      }),
    );
    expect(step5.nextRecommendedConnector).toBeNull();
  });

  it("infraChecklist truthfully tracks 7 Saudi Banks WPS, PDPL KSA Cloud Residency (always pending), VAPT (always pending), and Gov Credentials", () => {
    const fullyConnectedReport = computeSaudiCommercialReadiness(
      makeAllSaudiConnectors({
        wps_sif: "connected",
        gosi: "connected",
        qiwa: "connected",
        mudad: "connected",
        muqeem: "connected",
      }),
    );

    const byId = new Map(fullyConnectedReport.infraChecklist.map((item) => [item.id, item]));
    expect(fullyConnectedReport.infraChecklist).toHaveLength(4);

    // 7 Saudi Banks WPS
    const wpsEntry = byId.get("ksa-wps-7-banks");
    expect(wpsEntry).toBeDefined();
    expect(wpsEntry?.titleAr).toContain("7");
    expect(wpsEntry?.status).toBe("ready");

    // PDPL KSA Cloud Residency MUST remain pending (cannot be faked client-side)
    const pdplEntry = byId.get("ksa-pdpl-residency");
    expect(pdplEntry).toBeDefined();
    expect(pdplEntry?.titleAr).toContain("PDPL");
    expect(pdplEntry?.status).toBe("pending");

    // VAPT Certification MUST remain pending
    const vaptEntry = byId.get("ksa-vapt-certification");
    expect(vaptEntry).toBeDefined();
    expect(vaptEntry?.titleAr).toContain("VAPT");
    expect(vaptEntry?.status).toBe("pending");

    // Gov Production Credentials reflects all 4 gov platforms connected
    const govEntry = byId.get("ksa-gov-production-credentials");
    expect(govEntry).toBeDefined();
    expect(govEntry?.status).toBe("ready");
    expect(govEntry?.statusLabelAr).toContain("4/4");

    // When none configured, both WPS and Gov credentials are pending
    const pendingReport = computeSaudiCommercialReadiness(makeAllSaudiConnectors());
    const pendingById = new Map(pendingReport.infraChecklist.map((item) => [item.id, item]));
    expect(pendingById.get("ksa-wps-7-banks")?.status).toBe("pending");
    expect(pendingById.get("ksa-gov-production-credentials")?.status).toBe("pending");
    expect(pendingById.get("ksa-pdpl-residency")?.status).toBe("pending");
    expect(pendingById.get("ksa-vapt-certification")?.status).toBe("pending");
  });

  it("renders SaudiGovLaunchReadinessPanel in SSR with score, all 5 connector cards, 7 bank badges, checklist, and enabled buttons when canManage={true}", () => {
    const html = renderToStaticMarkup(
      React.createElement(SaudiGovLaunchReadinessPanel, {
        connectors: makeAllSaudiConnectors({ wps_sif: "configured" }),
        canManage: true,
        onConfigureConnector: vi.fn(),
        onTestConnector: vi.fn(),
      }),
    );

    expect(html).toContain('data-testid="saudi-gov-launch-readiness-panel"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('data-testid="saudi-readiness-score"');
    expect(html).toContain("12%");
    expect(html).toContain('aria-valuenow="12"');

    // All 5 connector cards
    const coreTypes: SaudiCoreConnectorType[] = ["gosi", "qiwa", "muqeem", "mudad", "wps_sif"];
    for (const type of coreTypes) {
      expect(html).toContain(`data-testid="saudi-connector-card-${type}"`);
    }

    // All 7 Saudi banks represented on the WPS SIF card
    for (const bank of Object.values(SAUDI_BANK_WPS_TEMPLATES)) {
      expect(html).toContain(bank.bankCode);
    }

    // Checklist & 4 checklist items
    expect(html).toContain('data-testid="saudi-commercial-launch-checklist"');
    expect(html).toContain('data-testid="saudi-checklist-item-ksa-wps-7-banks"');
    expect(html).toContain('data-testid="saudi-checklist-item-ksa-pdpl-residency"');
    expect(html).toContain('data-testid="saudi-checklist-item-ksa-vapt-certification"');
    expect(html).toContain('data-testid="saudi-checklist-item-ksa-gov-production-credentials"');

    // Recommended action CTA for configured wps_sif should prompt connection test
    expect(html).toContain("اختبار الاتصال الآن");
  });

  it("disables all connector action buttons in SaudiGovLaunchReadinessPanel when canManage={false}", () => {
    const html = renderToStaticMarkup(
      React.createElement(SaudiGovLaunchReadinessPanel, {
        connectors: makeAllSaudiConnectors({ wps_sif: "configured" }),
        canManage: false,
        onConfigureConnector: vi.fn(),
        onTestConnector: vi.fn(),
      }),
    );

    const buttonMatches = html.match(/<button\b[^>]*>/g) ?? [];
    // 1 recommended-action button + (5 cards * 2 action buttons) = 11 buttons
    expect(buttonMatches.length).toBeGreaterThanOrEqual(11);
    for (const btnTag of buttonMatches) {
      expect(btnTag).toContain('disabled=""');
    }
  });
});

// ============================================================================
// 5. IntegrationsView.tsx INTEGRATION & REGRESSION GUARD
// ============================================================================
describe("5. IntegrationsView.tsx Integration & Regression Guard", () => {
  it("imports and invokes useSaveConnectorConfigMutation inside handleSaveConfiguration (no stub-only fake toast)", () => {
    expect(integrationsViewSource).toContain("useSaveConnectorConfigMutation");
    expect(integrationsViewSource).toContain(
      "const saveConnectorConfigMutation = useSaveConnectorConfigMutation();",
    );
    expect(integrationsViewSource).toMatch(
      /const handleSaveConfiguration = async \(\) => \{[\s\S]*?await saveConnectorConfigMutation\.mutateAsync\(\{[\s\S]*?connectorId:\s*selectedConnector\.id,[\s\S]*?connectorType:\s*selectedConnector\.connectorType,[\s\S]*?configuration:\s*nextConfig,/,
    );
    expect(integrationsViewSource).toContain('data-testid="save-connector-config-btn"');
    expect(integrationsViewSource).toMatch(
      /data-testid="save-connector-config-btn"[\s\S]*?onClick=\{handleSaveConfiguration\}[\s\S]*?disabled=\{!canManage \|\| saveConnectorConfigMutation\.isPending\}/,
    );
  });

  it("mounts SaudiGovLaunchReadinessPanel inside the overview tab wired to handleOpenConfigure and handleOpenTest", () => {
    expect(integrationsViewSource).toContain(
      'import { SaudiGovLaunchReadinessPanel } from "./SaudiGovLaunchReadinessPanel"',
    );
    expect(integrationsViewSource).toMatch(
      /<TabsContent value="overview"[^>]*>[\s\S]*?<SaudiGovLaunchReadinessPanel[\s\S]*?connectors=\{connectors\}[\s\S]*?canManage=\{canManage\}[\s\S]*?onConfigureConnector=\{handleOpenConfigure\}[\s\S]*?onTestConnector=\{handleOpenTest\}/,
    );
  });

  it("preserves all 8 Integration Hub tabs and maintains truthful connector status contract", () => {
    const expectedTabs = [
      "overview",
      "connectors",
      "runs",
      "webhooks",
      "api_clients",
      "mappings",
      "files",
      "journals",
    ];
    for (const tab of expectedTabs) {
      expect(integrationsViewSource).toContain(`value="${tab}"`);
    }

    // Truthful status guard: saving configuration never fabricates 'connected' status
    const saveHandlerMatch = integrationsViewSource.match(
      /const handleSaveConfiguration = async \(\) => \{[\s\S]*?\n {2}\};/,
    );
    expect(saveHandlerMatch).not.toBeNull();
    expect(saveHandlerMatch?.[0]).not.toContain('status: "connected"');
  });
});
