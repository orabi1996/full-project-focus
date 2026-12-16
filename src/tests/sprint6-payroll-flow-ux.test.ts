// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SPRINT 6 — PAYROLL FLOW REDESIGN VERIFICATION SUITE:
// 5-STAGE LIFECYCLE STEPPER, 3-STEP WIZARD CHROME, 7-BANK SAUDI WPS & MUDAD
// MODAL, CROSS-TAB GUIDED HANDOFFS & PAYROLLVIEW INTEGRATION / REGRESSION GUARDS
// src/tests/sprint6-payroll-flow-ux.test.ts
// ============================================================================

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Isolate Radix Dialog portal boundary so SaudiBankWpsExportModal renders
// its full content deterministically under Node SSR (renderToStaticMarkup).
vi.mock("../components/ui/dialog", () => ({
  Dialog: ({
    open,
    children,
  }: {
    open?: boolean;
    children?: React.ReactNode;
  }) => (open ? React.createElement("div", { "data-mock-dialog": "open" }, children) : null),
  DialogContent: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLDivElement>) => React.createElement("div", props, children),
  DialogHeader: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLDivElement>) => React.createElement("div", props, children),
  DialogTitle: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLHeadingElement>) => React.createElement("h2", props, children),
  DialogDescription: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLParagraphElement>) => React.createElement("p", props, children),
  DialogFooter: ({
    children,
    ...props
  }: React.HTMLAttributes<HTMLDivElement>) => React.createElement("div", props, children),
}));

import {
  PayrollLifecycleStepper,
  resolvePayrollLifecycleStageIndex,
  type PayrollLifecycleStepperProps,
} from "../components/payroll/PayrollLifecycleStepper";
import {
  PayrollRunWizardChrome,
  type PayrollRunWizardChromeProps,
} from "../components/payroll/PayrollRunWizardChrome";
import { SaudiBankWpsExportModal } from "../components/payroll/SaudiBankWpsExportModal";
import {
  SalaryFilesPanel,
  type PayrollTabKey as SalaryFilesTabKey,
} from "../components/payroll/SalaryFilesPanel";
import {
  PayrollPaymentsPanel,
  type PayrollTabKey as PaymentsTabKey,
} from "../components/payroll/PayrollPaymentsPanel";
import {
  BankTransferPanel,
  type PayrollTabKey as BankTransferTabKey,
} from "../components/payroll/BankTransferPanel";
import {
  MUDAD_JUSTIFICATION_CODES,
  SAUDI_BANK_WPS_TEMPLATES,
  buildSaudiBankWPSContent,
  isValidIbanMod97,
  validateMudadSalaryParity,
  type MudadJustificationCode,
  type SaudiWpsBankKey,
} from "../lib/utils/export-helpers";
import type { Employee, EmployeePayrollDetail, PayrollRun } from "../types";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

const payrollLifecycleStepperSource = readSource(
  "src/components/payroll/PayrollLifecycleStepper.tsx",
);
const payrollRunWizardChromeSource = readSource(
  "src/components/payroll/PayrollRunWizardChrome.tsx",
);
const saudiBankWpsModalSource = readSource(
  "src/components/payroll/SaudiBankWpsExportModal.tsx",
);
const salaryFilesPanelSource = readSource(
  "src/components/payroll/SalaryFilesPanel.tsx",
);
const payrollPaymentsPanelSource = readSource(
  "src/components/payroll/PayrollPaymentsPanel.tsx",
);
const bankTransferPanelSource = readSource(
  "src/components/payroll/BankTransferPanel.tsx",
);
const payrollViewSource = readSource("src/components/payroll/PayrollView.tsx");

// Valid Mod-97 Saudi IBAN used across KSA WPS test fixtures
const VALID_SAUDI_IBAN_1 = "SA0380000000608010167519";
const VALID_SAUDI_IBAN_2 = "SA4420000001234567891234";
const INVALID_SAUDI_IBAN = "SA0000000000000000000000";

function makeLifecycleProps(
  overrides: Partial<PayrollLifecycleStepperProps> = {},
): PayrollLifecycleStepperProps {
  return {
    status: "under_review",
    blockingExceptionsCount: 0,
    article93BlockersCount: 0,
    warningExceptionsCount: 0,
    canApprovePayroll: true,
    canManagePayroll: true,
    isApproving: false,
    isLocking: false,
    onApprove: vi.fn(),
    onLock: vi.fn(),
    onGoToPayments: vi.fn(),
    onOpenBankWps: vi.fn(),
    onGoToBankTransfer: vi.fn(),
    ...overrides,
  };
}

function makeWizardProps(
  overrides: Partial<PayrollRunWizardChromeProps> = {},
): PayrollRunWizardChromeProps {
  return {
    currentStep: 1,
    onStepSelect: vi.fn(),
    periodMonth: 4,
    periodYear: 2026,
    countryLabel: "المملكة العربية السعودية",
    currencyCode: "SAR",
    groupLabel: "الموظفون الدائمون",
    branchLabel: "فرع الرياض",
    selectedEmployeesCount: 18,
    totalEligibleCount: 24,
    ...overrides,
  };
}

function makeSamplePayrollRun(overrides: Partial<PayrollRun> = {}): PayrollRun {
  return {
    id: "run-2026-04",
    companyId: "comp-1",
    payrollGroupId: "grp-1",
    payrollGroupName: "المجموعة الرئيسية",
    periodYear: 2026,
    periodMonth: 4,
    calculationBasis: "fixed_30_days",
    status: "locked",
    currency: "SAR",
    countryCode: "SA",
    totalEmployees: 2,
    totalBasicSalary: 18000,
    totalAllowances: 6000,
    totalOvertimeAmount: 0,
    totalDeductions: 2000,
    totalNetSalary: 22000,
    totalEmployerGosi: 2200,
    ...overrides,
  };
}

function makeSamplePayrollDetail(
  overrides: Partial<EmployeePayrollDetail> = {},
): EmployeePayrollDetail {
  return {
    id: "det-1",
    payrollRunId: "run-2026-04",
    employeeId: "emp-1",
    employeeNo: "EMP-1001",
    employeeName: "خالد العتيبي",
    jobTitle: "مهندس برمجيات",
    departmentName: "التقنية",
    bankName: "مصرف الراجحي",
    iban: VALID_SAUDI_IBAN_1,
    basicSalary: 10000,
    housingAllowance: 2500,
    transportAllowance: 1000,
    otherAllowances: 0,
    overtimeHours: 0,
    overtimeAmount: 0,
    retroAdjustments: 0,
    bonusAmount: 0,
    grossSalary: 13500,
    unpaidLeaveDeduction: 0,
    absenceLateDeduction: 0,
    loanInstallmentDeduction: 0,
    gosiEmployeeDeduction: 1218.75,
    gosiEmployerContribution: 1468.75,
    otherDeductions: 0,
    totalDeductions: 1218.75,
    netSalary: 12281.25,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    ...overrides,
  };
}

function makeSampleEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "emp-1",
    employeeNo: "EMP-1001",
    firstNameAr: "خالد",
    lastNameAr: "العتيبي",
    firstNameEn: "Khalid",
    lastNameEn: "Alotaibi",
    fullName: "خالد العتيبي",
    email: "khalid@example.sa",
    phone: "+966500000001",
    nationalIdOrIqama: "1098765432",
    nationality: "SA",
    birthDate: "1992-05-15",
    subsidiaryId: "sub-1",
    departmentId: "dept-1",
    departmentName: "التقنية",
    jobTitleAr: "مهندس برمجيات",
    jobTitleEn: "Software Engineer",
    workLocationId: "loc-1",
    contractType: "full_time",
    status: "active",
    completionScore: 100,
    hireDate: "2023-01-01",
    basicSalary: 10000,
    housingAllowance: 2500,
    transportAllowance: 1000,
    otherAllowances: 0,
    totalSalary: 13500,
    iban: VALID_SAUDI_IBAN_1,
    bankName: "مصرف الراجحي",
    ...overrides,
  };
}

// ============================================================================
// 1. 5-STAGE LIFECYCLE MAPPING (resolvePayrollLifecycleStageIndex)
// ============================================================================
describe("1. Sprint 6 Payroll Lifecycle Stage Mapping (resolvePayrollLifecycleStageIndex)", () => {
  it("maps preparation/calculation statuses (draft, calculating, calculated, reversed) to stage 0", () => {
    expect(resolvePayrollLifecycleStageIndex("draft")).toBe(0);
    expect(resolvePayrollLifecycleStageIndex("calculating")).toBe(0);
    expect(resolvePayrollLifecycleStageIndex("calculated")).toBe(0);
    expect(resolvePayrollLifecycleStageIndex("reversed")).toBe(0);
  });

  it("maps review/audit statuses (under_review, ready_for_review, pending_approval) to stage 1", () => {
    expect(resolvePayrollLifecycleStageIndex("under_review")).toBe(1);
    expect(resolvePayrollLifecycleStageIndex("ready_for_review")).toBe(1);
    expect(resolvePayrollLifecycleStageIndex("pending_approval")).toBe(1);
  });

  it("maps approved status to stage 2", () => {
    expect(resolvePayrollLifecycleStageIndex("approved")).toBe(2);
  });

  it("maps locked/processing statuses (locked, confirmed_locked, payment_processing) to stage 3", () => {
    expect(resolvePayrollLifecycleStageIndex("locked")).toBe(3);
    expect(resolvePayrollLifecycleStageIndex("confirmed_locked")).toBe(3);
    expect(resolvePayrollLifecycleStageIndex("payment_processing")).toBe(3);
  });

  it("maps disbursement completion statuses (paid, closed) to stage 4", () => {
    expect(resolvePayrollLifecycleStageIndex("paid")).toBe(4);
    expect(resolvePayrollLifecycleStageIndex("closed")).toBe(4);
  });

  it("normalizes casing/whitespace and falls back safely to 0 for unknown or empty statuses", () => {
    expect(resolvePayrollLifecycleStageIndex("  APPROVED  ")).toBe(2);
    expect(resolvePayrollLifecycleStageIndex("Locked")).toBe(3);
    expect(resolvePayrollLifecycleStageIndex("PAID")).toBe(4);
    expect(resolvePayrollLifecycleStageIndex("")).toBe(0);
    expect(resolvePayrollLifecycleStageIndex("   ")).toBe(0);
    expect(resolvePayrollLifecycleStageIndex("unrecognized_status")).toBe(0);
  });
});

// ============================================================================
// 2. PayrollLifecycleStepper RENDERING & GUIDED CTA BEHAVIOR (SSR)
// ============================================================================
describe("2. PayrollLifecycleStepper Rendering & Guided CTA Behavior", () => {
  it("renders data-testid='payroll-lifecycle-stepper' with all 5 Arabic stage labels and RTL dir", () => {
    const html = renderToStaticMarkup(
      React.createElement(PayrollLifecycleStepper, makeLifecycleProps({ status: "under_review" })),
    );

    expect(html).toContain('data-testid="payroll-lifecycle-stepper"');
    expect(html).toContain('dir="rtl"');
    for (let idx = 0; idx < 5; idx += 1) {
      expect(html).toContain(`data-testid="payroll-lifecycle-stage-${idx}"`);
    }

    // All 5 Arabic stage labels present
    expect(html).toContain("الاحتساب");
    expect(html).toContain("المراجعة");
    expect(html).toContain("الاعتماد");
    expect(html).toContain("القفل");
    expect(html).toContain("الصرف");
    expect(html).toContain("المرحلة 2 من 5");
    expect(html).toContain('aria-current="step"');
  });

  it("blocks and disables approve CTA and renders lifecycle-review-blockers-badge when blockingExceptionsCount > 0", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({
          status: "under_review",
          blockingExceptionsCount: 3,
          article93BlockersCount: 0,
        }),
      ),
    );

    expect(html).toContain('data-testid="lifecycle-review-blockers-badge"');
    expect(html).toContain("3 معوق للاعتماد");
    expect(html).toContain('data-testid="lifecycle-action-approve"');
    expect(html).toMatch(/disabled=""[^>]*data-testid="lifecycle-action-approve"/);
    expect(html).toContain("3 استثناءات مانعة للاعتماد");
  });

  it("blocks and disables approve CTA and renders Article 93 warning when article93BlockersCount > 0", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({
          status: "calculated",
          blockingExceptionsCount: 1,
          article93BlockersCount: 2,
        }),
      ),
    );

    expect(html).toContain('data-testid="lifecycle-review-blockers-badge"');
    expect(html).toContain("3 معوق للاعتماد");
    expect(html).toContain("المادة 93");
    expect(html).toMatch(/disabled=""[^>]*data-testid="lifecycle-action-approve"/);
  });

  it("enables approve CTA when approval-eligible with zero blockers and shows non-blocking warning badge if warnings exist", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({
          status: "under_review",
          blockingExceptionsCount: 0,
          article93BlockersCount: 0,
          warningExceptionsCount: 2,
        }),
      ),
    );

    expect(html).not.toContain('data-testid="lifecycle-review-blockers-badge"');
    expect(html).toContain('data-testid="lifecycle-review-warnings-badge"');
    expect(html).toContain("2 تنبيه مراجعة");
    expect(html).toContain('data-testid="lifecycle-action-approve"');
    expect(html).not.toMatch(/disabled=""[^>]*data-testid="lifecycle-action-approve"/);
    expect(html).toContain("اعتماد المسير والانتقال للقفل");
  });

  it("renders guided lock CTA when status === 'approved' and blocks lock if blockers remain", () => {
    const readyHtml = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({ status: "approved", blockingExceptionsCount: 0 }),
      ),
    );
    expect(readyHtml).toContain("المرحلة 3 من 5");
    expect(readyHtml).toContain('data-testid="lifecycle-action-lock"');
    expect(readyHtml).toContain("قفل المسير وتثبيت السلف");
    expect(readyHtml).not.toMatch(/disabled=""[^>]*data-testid="lifecycle-action-lock"/);

    const blockedHtml = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({ status: "approved", article93BlockersCount: 1 }),
      ),
    );
    expect(blockedHtml).toContain('data-testid="lifecycle-review-blockers-badge"');
    expect(blockedHtml).toMatch(/disabled=""[^>]*data-testid="lifecycle-action-lock"/);
  });

  it("surfaces payments handoff and Saudi 7-bank WPS export CTAs when status === 'locked'", () => {
    const html = renderToStaticMarkup(
      React.createElement(PayrollLifecycleStepper, makeLifecycleProps({ status: "locked" })),
    );

    expect(html).toContain("المرحلة 4 من 5");
    expect(html).toContain("مغلق ومؤكد");
    expect(html).toContain('data-testid="lifecycle-action-payments"');
    expect(html).toContain("الانتقال لدفع الرواتب والصرف");
    expect(html).toContain('data-testid="lifecycle-action-wps"');
    expect(html).toContain("تصدير ملف البنك (WPS)");
  });

  it("renders completion state and bank transfer quick action when status === 'paid'", () => {
    const html = renderToStaticMarkup(
      React.createElement(PayrollLifecycleStepper, makeLifecycleProps({ status: "paid" })),
    );

    expect(html).toContain("المرحلة 5 من 5");
    expect(html).toContain("تم الصرف بنجاح");
    expect(html).toContain('data-testid="lifecycle-action-bank-transfer"');
    expect(html).toContain("تم صرف المسير بالكامل — عرض التحويل البنكي");
  });

  it("falls back to non-privileged status badge when user lacks approve/manage permissions", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PayrollLifecycleStepper,
        makeLifecycleProps({
          status: "locked",
          canApprovePayroll: false,
          canManagePayroll: false,
        }),
      ),
    );

    expect(html).not.toContain('data-testid="lifecycle-action-payments"');
    expect(html).not.toContain('data-testid="lifecycle-action-wps"');
    expect(html).toContain("بانتظار الإجراء المصرح به");
  });
});

// ============================================================================
// 3. PayrollRunWizardChrome RENDERING & LIVE SUMMARY (SSR)
// ============================================================================
describe("3. PayrollRunWizardChrome Rendering & Live Summary", () => {
  it("renders payroll-run-wizard-stepper with all 3 Arabic steps and marks active step with aria-current='step'", () => {
    const step1Html = renderToStaticMarkup(
      React.createElement(PayrollRunWizardChrome, makeWizardProps({ currentStep: 1 })),
    );

    expect(step1Html).toContain('data-testid="payroll-run-wizard-stepper"');
    expect(step1Html).toContain('data-testid="payroll-wizard-step-1"');
    expect(step1Html).toContain('data-testid="payroll-wizard-step-2"');
    expect(step1Html).toContain('data-testid="payroll-wizard-step-3"');
    expect(step1Html).toContain("تحديد الدورة والنطاق");
    expect(step1Html).toContain("اختيار ومراجعة الموظفين");
    expect(step1Html).toContain("المعاينة والاعتماد");
    expect(step1Html).toMatch(/data-testid="payroll-wizard-step-1"[^>]*aria-current="step"/);
    expect(step1Html).not.toMatch(/data-testid="payroll-wizard-step-2"[^>]*aria-current="step"/);

    const step2Html = renderToStaticMarkup(
      React.createElement(PayrollRunWizardChrome, makeWizardProps({ currentStep: 2 })),
    );
    expect(step2Html).toMatch(/data-testid="payroll-wizard-step-2"[^>]*aria-current="step"/);
    expect(step2Html).toContain("مكتمل — انقر للعودة");

    const step3Html = renderToStaticMarkup(
      React.createElement(PayrollRunWizardChrome, makeWizardProps({ currentStep: 3 })),
    );
    expect(step3Html).toMatch(/data-testid="payroll-wizard-step-3"[^>]*aria-current="step"/);
  });

  it("renders payroll-wizard-live-summary with MM/YYYY period, country/currency, scope, and employee count", () => {
    const html = renderToStaticMarkup(
      React.createElement(PayrollRunWizardChrome, makeWizardProps()),
    );

    expect(html).toContain('data-testid="payroll-wizard-live-summary"');
    expect(html).toContain("04/2026");
    expect(html).toContain("المملكة العربية السعودية");
    expect(html).toContain("(SAR)");
    expect(html).toContain("الموظفون الدائمون · فرع الرياض");
    expect(html).toContain("18 موظف");
    expect(html).toContain("/ 24");
  });

  it("clamps invalid month inputs and falls back cleanly for omitted optional metadata", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        PayrollRunWizardChrome,
        makeWizardProps({
          periodMonth: 15,
          periodYear: 2026,
          countryLabel: undefined,
          currencyCode: undefined,
          groupLabel: undefined,
          branchLabel: undefined,
          selectedEmployeesCount: -5,
          totalEligibleCount: undefined,
        }),
      ),
    );

    expect(html).toContain("12/2026");
    expect(html).toContain("غير محددة");
    expect(html).toContain("(SAR)");
    expect(html).toContain("جميع موظفي المنشأة");
    expect(html).toContain("0 موظف");
  });
});

// ============================================================================
// 4. SaudiBankWpsExportModal 7-BANK & COMPLIANCE INTEGRATION
// ============================================================================
describe("4. SaudiBankWpsExportModal 7-Bank Templates & Compliance Integration", () => {
  const EXPECTED_SAUDI_BANKS: readonly SaudiWpsBankKey[] = [
    "alrajhi",
    "snb",
    "alinma",
    "riyad",
    "sab",
    "anb",
    "bsf",
  ];

  it("integrates all 7 Saudi bank WPS templates with distinct SARIE codes, SWIFT BICs, and file naming", () => {
    const keys = Object.keys(SAUDI_BANK_WPS_TEMPLATES) as SaudiWpsBankKey[];
    expect(keys).toHaveLength(7);
    expect(keys).toEqual(expect.arrayContaining([...EXPECTED_SAUDI_BANKS]));

    const sarieCodes = new Set<string>();
    const bankCodes = new Set<string>();
    for (const key of EXPECTED_SAUDI_BANKS) {
      const tpl = SAUDI_BANK_WPS_TEMPLATES[key];
      sarieCodes.add(tpl.sarieCode);
      bankCodes.add(tpl.bankCode);
      const fileName = tpl.formatFileName("7001234567", "202604");
      expect(fileName).toContain("7001234567");
      expect(fileName).toContain("202604");
      expect(fileName.endsWith(`.${tpl.fileExtension}`)).toBe(true);
    }
    expect(sarieCodes.size).toBe(7);
    expect(bankCodes.size).toBe(7);
  });

  it("validates Saudi IBANs via ISO Mod-97 and Mudad >20% net drop parity with justification codes", () => {
    expect(isValidIbanMod97(VALID_SAUDI_IBAN_1)).toBe(true);
    expect(isValidIbanMod97(VALID_SAUDI_IBAN_2)).toBe(true);
    expect(isValidIbanMod97(INVALID_SAUDI_IBAN)).toBe(false);
    expect(isValidIbanMod97("SA1234")).toBe(false);
    expect(isValidIbanMod97("")).toBe(false);

    // Compliant (<= 20% drop)
    const compliant = validateMudadSalaryParity(10000, 8500, null);
    expect(compliant.valid).toBe(true);
    expect(compliant.status).toBe("compliant");
    expect(compliant.requiresJustification).toBe(false);

    // Blocked (> 20% drop without justification)
    const blocked = validateMudadSalaryParity(10000, 7000, null);
    expect(blocked.valid).toBe(false);
    expect(blocked.status).toBe("blocked");
    expect(blocked.requiresJustification).toBe(true);
    expect(blocked.dropPercent).toBe(30);

    // Justified (> 20% drop with approved Mudad code)
    const codes = Object.keys(MUDAD_JUSTIFICATION_CODES) as MudadJustificationCode[];
    expect(codes.length).toBeGreaterThanOrEqual(8);
    const justified = validateMudadSalaryParity(10000, 7000, "UNPAID_LEAVE");
    expect(justified.valid).toBe(true);
    expect(justified.status).toBe("justified");
    expect(justified.hasValidJustification).toBe(true);
  });

  it("builds valid SCR/EDR WPS content via buildSaudiBankWPSContent for every Saudi bank", () => {
    for (const bankKey of EXPECTED_SAUDI_BANKS) {
      const content = buildSaudiBankWPSContent(bankKey, {
        establishmentId: "7001234567",
        fileCreationDate: "2026-04-28",
        fileCreationTime: "0930",
        salaryYearMonth: "202604",
        records: [
          {
            employeeId: "emp-1",
            employeeNo: "EMP-1001",
            nationalIdOrIqama: "1098765432",
            employeeName: "خالد العتيبي",
            iban: VALID_SAUDI_IBAN_1,
            basicSalary: 10000,
            housingAllowance: 2500,
            otherEarnings: 1000,
            deductions: 1218.75,
            netSalary: 12281.25,
          },
        ],
      });

      const lines = content.trim().split("\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain(
        `SCR,7001234567,${SAUDI_BANK_WPS_TEMPLATES[bankKey].bankCode},20260428,0930,12281.25,1,202604`,
      );
      expect(lines[1]).toContain("EDR,");
      expect(lines[1]).toContain(VALID_SAUDI_IBAN_1);
    }
  });

  it("renders all 7 bank cards, Mod-97 IBAN check, Mudad parity check, and download button in SSR", () => {
    const compliantDetail = makeSamplePayrollDetail();
    const compliantEmp = makeSampleEmployee();
    const html = renderToStaticMarkup(
      React.createElement(SaudiBankWpsExportModal, {
        open: true,
        onOpenChange: vi.fn(),
        run: makeSamplePayrollRun(),
        details: [compliantDetail],
        employees: [compliantEmp],
        establishmentId: "7001234567",
        employerBankCode: "NCBK",
      }),
    );

    expect(html).toContain('data-testid="saudi-bank-wps-modal"');
    for (const bankKey of EXPECTED_SAUDI_BANKS) {
      expect(html).toContain(`data-testid="saudi-bank-card-${bankKey}"`);
    }
    // Pre-selected SNB via employerBankCode="NCBK"
    expect(html).toMatch(/data-testid="saudi-bank-card-snb"[^>]*aria-pressed="true"/);
    expect(html).toContain('data-testid="saudi-wps-iban-check"');
    expect(html).toContain("1 / 1 آيبان صالح");
    expect(html).toContain('data-testid="saudi-wps-mudad-check"');
    expect(html).toContain("متوافق (1/1)");
    expect(html).toContain('data-testid="saudi-bank-wps-download-btn"');
    expect(html).not.toMatch(/disabled=""[^>]*data-testid="saudi-bank-wps-download-btn"/);
  });

  it("flags invalid IBANs and >20% Mudad net drops with justification selector options", () => {
    const badDetail = makeSamplePayrollDetail({
      id: "det-bad",
      employeeId: "emp-bad",
      employeeNo: "EMP-9001",
      employeeName: "سعد القحطاني",
      iban: INVALID_SAUDI_IBAN,
      grossSalary: 10000,
      totalDeductions: 3500,
      netSalary: 6500, // 35% drop -> triggers Mudad justification
    });
    const badEmp = makeSampleEmployee({
      id: "emp-bad",
      employeeNo: "EMP-9001",
      fullName: "سعد القحطاني",
      totalSalary: 10000,
      iban: INVALID_SAUDI_IBAN,
    });

    const html = renderToStaticMarkup(
      React.createElement(SaudiBankWpsExportModal, {
        open: true,
        onOpenChange: vi.fn(),
        run: makeSamplePayrollRun(),
        details: [badDetail],
        employees: [badEmp],
        establishmentId: "7001234567",
      }),
    );

    expect(html).toContain("0 / 1 آيبان صالح");
    expect(html).toContain("Mod-97 غير صالح");
    expect(html).toContain("1 يتطلب تبرير مدد");
    expect(html).toContain("-35%");
    expect(html).toContain("UNPAID_LEAVE");
    expect(html).toContain(MUDAD_JUSTIFICATION_CODES.UNPAID_LEAVE);
    expect(html).toContain("أكمل متطلبات الجاهزية أعلاه قبل اعتماد التحميل البنكي");
  });

  it("verifies SaudiBankWpsExportModal source contract imports and wires all 5 WPS/Mudad helpers", () => {
    expect(saudiBankWpsModalSource).toContain("SAUDI_BANK_WPS_TEMPLATES");
    expect(saudiBankWpsModalSource).toContain("isValidIbanMod97");
    expect(saudiBankWpsModalSource).toContain("validateMudadSalaryParity");
    expect(saudiBankWpsModalSource).toContain("MUDAD_JUSTIFICATION_CODES");
    expect(saudiBankWpsModalSource).toContain("buildSaudiBankWPSContent");
    expect(saudiBankWpsModalSource).toContain('data-testid="saudi-wps-iban-check"');
    expect(saudiBankWpsModalSource).toContain('data-testid="saudi-wps-mudad-check"');
    expect(saudiBankWpsModalSource).toContain('data-testid="saudi-bank-wps-download-btn"');
  });
});

// ============================================================================
// 5. CROSS-TAB GUIDED HANDOFFS (SalaryFilesPanel, PayrollPaymentsPanel, BankTransferPanel)
// ============================================================================
describe("5. Cross-Tab Guided Handoffs & Zero Dead-End Empty States", () => {
  it("exports unified PayrollTabKey type across all 3 child panels", () => {
    const t1: SalaryFilesTabKey = "runs";
    const t2: PaymentsTabKey = "payments";
    const t3: BankTransferTabKey = "bank";
    expect([t1, t2, t3]).toEqual(["runs", "payments", "bank"]);

    for (const source of [
      salaryFilesPanelSource,
      payrollPaymentsPanelSource,
      bankTransferPanelSource,
    ]) {
      expect(source).toContain('export type PayrollTabKey = "runs" | "salaryFiles" | "payments" | "bank"');
      expect(source).toContain("activeRunLabel?: string");
      expect(source).toContain("activeRunStatus?: string");
      expect(source).toContain("onNavigateTab?: (tab: PayrollTabKey) => void");
      expect(source).toContain("onOpenBankWps?: () => void");
      expect(source).toContain('data-testid="payroll-stage-context-bar"');
      expect(source).toContain("لا يوجد مسيّر رواتب محتسب بعد");
      expect(source).toContain("الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير");
    }
  });

  it("SalaryFilesPanel renders stage context bar with guided actions when active run exists, and zero-dead-end CTA when empty", () => {
    const activeHtml = renderToStaticMarkup(
      React.createElement(SalaryFilesPanel, {
        initialRunId: "run-2026-04",
        activeRunLabel: "04/2026 — المجموعة الرئيسية",
        activeRunStatus: "locked",
        onNavigateTab: vi.fn(),
        onOpenBankWps: vi.fn(),
      }),
    );
    expect(activeHtml).toContain('data-testid="payroll-stage-context-bar"');
    expect(activeHtml).toContain("مسير 04/2026 — المجموعة الرئيسية");
    expect(activeHtml).toContain("مغلق ومؤكد");
    expect(activeHtml).toContain("العودة للمسير");
    expect(activeHtml).toContain("تصدير ملف البنك WPS");
    expect(activeHtml).toContain("الانتقال لدفع الرواتب");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(SalaryFilesPanel, {
        onNavigateTab: vi.fn(),
      }),
    );
    expect(emptyHtml).toContain("لا يوجد مسيّر رواتب محتسب بعد");
    expect(emptyHtml).toContain("الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير");
  });

  it("PayrollPaymentsPanel renders stage context bar with WPS/Bank handoffs when active run exists, and zero-dead-end CTA when empty", () => {
    const activeHtml = renderToStaticMarkup(
      React.createElement(PayrollPaymentsPanel, {
        initialRunId: "run-2026-04",
        activeRunLabel: "04/2026 — المجموعة الرئيسية",
        activeRunStatus: "locked",
        onNavigateTab: vi.fn(),
        onOpenBankWps: vi.fn(),
      }),
    );
    expect(activeHtml).toContain('data-testid="payroll-stage-context-bar"');
    expect(activeHtml).toContain("مسير 04/2026 — المجموعة الرئيسية");
    expect(activeHtml).toContain("مغلق ومؤكد");
    expect(activeHtml).toContain("العودة للمسير");
    expect(activeHtml).toContain("تصدير ملف البنك WPS");
    expect(activeHtml).toContain("الانتقال للتحويل البنكي");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(PayrollPaymentsPanel, {
        onNavigateTab: vi.fn(),
      }),
    );
    expect(emptyHtml).toContain("لا يوجد مسيّر رواتب محتسب بعد");
    expect(emptyHtml).toContain("الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير");
  });

  it("BankTransferPanel renders stage context bar with Payments/WPS handoffs when active run exists, and zero-dead-end CTA when empty", () => {
    const activeHtml = renderToStaticMarkup(
      React.createElement(BankTransferPanel, {
        initialRunId: "run-2026-04",
        activeRunLabel: "04/2026 — المجموعة الرئيسية",
        activeRunStatus: "paid",
        onNavigateTab: vi.fn(),
        onOpenBankWps: vi.fn(),
      }),
    );
    expect(activeHtml).toContain('data-testid="payroll-stage-context-bar"');
    expect(activeHtml).toContain("مسير 04/2026 — المجموعة الرئيسية");
    expect(activeHtml).toContain("تم الصرف بنجاح");
    expect(activeHtml).toContain("العودة للمسير");
    expect(activeHtml).toContain("الانتقال لدفع الرواتب");
    expect(activeHtml).toContain("تصدير ملف البنك WPS");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(BankTransferPanel, {
        onNavigateTab: vi.fn(),
      }),
    );
    expect(emptyHtml).toContain("لا يوجد مسيّر رواتب محتسب بعد");
    expect(emptyHtml).toContain("الانتقال لمسيرات الرواتب لإنشاء أو قفل مسير");
  });
});

// ============================================================================
// 6. PayrollView.tsx FULL INTEGRATION & REGRESSION GUARDS
// ============================================================================
describe("6. PayrollView.tsx Full Integration & Regression Guards", () => {
  it("mounts PayrollLifecycleStepper, PayrollRunWizardChrome, and SaudiBankWpsExportModal with complete prop wiring", () => {
    expect(payrollViewSource).toContain(
      'import { PayrollLifecycleStepper } from "./PayrollLifecycleStepper"',
    );
    expect(payrollViewSource).toContain(
      'import { PayrollRunWizardChrome } from "./PayrollRunWizardChrome"',
    );
    expect(payrollViewSource).toContain(
      'import { SaudiBankWpsExportModal } from "./SaudiBankWpsExportModal"',
    );

    expect(payrollViewSource).toMatch(
      /<PayrollLifecycleStepper[\s\S]*status=\{selectedRun\.status\}[\s\S]*blockingExceptionsCount=\{blockingExceptions\.length\}[\s\S]*article93BlockersCount=\{article93Blockers\.length\}[\s\S]*onApprove=\{handleApproveSelectedRun\}[\s\S]*onLock=\{handleLockSelectedRun\}[\s\S]*onGoToPayments=\{\(\) => setActiveTab\("payments"\)\}[\s\S]*onOpenBankWps=\{\(\) => setIsBankWpsModalOpen\(true\)\}[\s\S]*onGoToBankTransfer=\{\(\) => setActiveTab\("bank"\)\}/,
    );

    expect(payrollViewSource).toMatch(
      /<PayrollRunWizardChrome[\s\S]*currentStep=\{runWizardStep\}[\s\S]*onStepSelect=\{setRunWizardStep\}[\s\S]*periodMonth=\{runMonth\}[\s\S]*periodYear=\{runYear\}[\s\S]*selectedEmployeesCount=\{selectedRunStats\.count\}/,
    );

    expect(payrollViewSource).toMatch(
      /<SaudiBankWpsExportModal[\s\S]*open=\{isBankWpsModalOpen\}[\s\S]*onOpenChange=\{setIsBankWpsModalOpen\}[\s\S]*run=\{selectedRun\}[\s\S]*details=\{selectedRunDetails\}[\s\S]*employees=\{employees\}[\s\S]*establishmentId=\{companyEstablishmentId\}[\s\S]*employerBankCode=\{companyEmployerBankCode\}/,
    );
  });

  it("wires onNavigateTab and onOpenBankWps (plus run context) to SalaryFilesPanel, PayrollPaymentsPanel, and BankTransferPanel", () => {
    expect(payrollViewSource).toMatch(
      /<SalaryFilesPanel[\s\S]*initialRunId=\{selectedRun\?\.id\}[\s\S]*activeRunLabel=\{activeRunLabel\}[\s\S]*activeRunStatus=\{selectedRun\?\.status\}[\s\S]*onNavigateTab=\{\(tab\) => setActiveTab\(tab\)\}[\s\S]*onOpenBankWps=\{\(\) => setIsBankWpsModalOpen\(true\)\}/,
    );
    expect(payrollViewSource).toMatch(
      /<BankTransferPanel[\s\S]*initialRunId=\{selectedRun\?\.id\}[\s\S]*activeRunLabel=\{activeRunLabel\}[\s\S]*activeRunStatus=\{selectedRun\?\.status\}[\s\S]*onNavigateTab=\{\(tab\) => setActiveTab\(tab\)\}[\s\S]*onOpenBankWps=\{\(\) => setIsBankWpsModalOpen\(true\)\}/,
    );
    expect(payrollViewSource).toMatch(
      /<PayrollPaymentsPanel[\s\S]*initialRunId=\{selectedRun\?\.id\}[\s\S]*activeRunLabel=\{activeRunLabel\}[\s\S]*activeRunStatus=\{selectedRun\?\.status\}[\s\S]*onNavigateTab=\{\(tab\) => setActiveTab\(tab\)\}[\s\S]*onOpenBankWps=\{\(\) => setIsBankWpsModalOpen\(true\)\}/,
    );
  });

  it("preserves critical E2E Arabic labels, Saudi WPS modal trigger, all 4 payroll tabs, and self-only loan security guard", () => {
    // Critical E2E button labels & testids
    expect(payrollViewSource).toContain("تحميل ملف حماية الأجور (SIF)");
    expect(payrollViewSource).toContain("تشغيل مسير رواتب جديد");
    expect(payrollViewSource).toContain('data-testid="open-saudi-bank-wps-btn"');

    // All 4 payroll tabs preserved
    expect(payrollViewSource).toContain('value="runs"');
    expect(payrollViewSource).toContain("مسيرات الرواتب الشهرية");
    expect(payrollViewSource).toContain('value="salaryFiles"');
    expect(payrollViewSource).toContain("ملفات الرواتب");
    expect(payrollViewSource).toContain('value="payments"');
    expect(payrollViewSource).toContain("دفع الرواتب");
    expect(payrollViewSource).toContain('value="bank"');
    expect(payrollViewSource).toContain("التحويل البنكي");

    // Self-only loan requester security invariant preserved
    expect(payrollViewSource).toContain("const isSelfOnlyLoanRequester = currentRole === \"employee\"");
    expect(payrollViewSource).toContain(
      "const targetEmployeeId = isSelfOnlyLoanRequester ? currentUser?.id || \"\" : loanEmpId",
    );

    // Zero hardcoded fake bank / IBAN regression guard
    expect(payrollViewSource).not.toContain("NCBKSA");
    expect(payrollViewSource).not.toContain("SA0000000000000000000000");

    // Stepper & Wizard chrome source invariants
    expect(payrollLifecycleStepperSource).toContain("export function resolvePayrollLifecycleStageIndex");
    expect(payrollRunWizardChromeSource).toContain('data-testid="payroll-run-wizard-stepper"');
  });
});
