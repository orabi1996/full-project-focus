import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyExpirySeverity,
  computeComplianceExpiryRadar,
  computeDaysRemaining,
  filterComplianceExpiryItems,
  formatExpiryDaysRemainingAr,
  normalizeIsoDate,
  type ComplianceExpiryAlertItem,
} from "../lib/domains/compliance/expiry-radar-engine";
import {
  DEFAULT_LOAN_POLICY_PRESETS,
  computeBranchLoanBudgetSummary,
  createDefaultBasicDataSetupState,
  evaluateEmployeeLoanAgainstPolicy,
  type CompanyBranchDocumentRecord,
} from "../lib/domains/setup/basic-data-setup-store";
import {
  COUNTRY_LABOR_LAW_BLUEPRINTS,
  LABOR_LAW_PILLARS,
  auditSystemAgainstLaborLaw,
  buildLaborLawCompliantSetupState,
} from "../lib/domains/setup/labor-law-auto-setup";
import { computeMultiBranchExecutiveAnalytics } from "../lib/domains/organization/branch-analytics-engine";
import { evaluatePayrollGosiSummary } from "../lib/domains/payroll/regulations-payroll-bridge";
import type {
  CompanyDocument,
  CompanyProfile,
  Employee,
  LeaveTypePolicy,
  ShiftDefinition,
  WorkLocation,
} from "../types";

type EmployeeWithMetadata = Employee & {
  metadata?: Record<string, unknown>;
};

const REF_DATE = "2026-06-01";

const mockWorkLocations: WorkLocation[] = [
  {
    id: "loc-riyadh",
    companyId: "comp-qa",
    code: "RUH-HQ",
    nameAr: "فرع الرياض الرئيسي",
    nameEn: "Riyadh Main Branch",
    city: "الرياض",
    country: "SA",
    address: "طريق الملك فهد - الرياض",
    latitude: 24.7136,
    longitude: 46.6753,
    radiusMeters: 250,
    locationType: "headquarters",
    timezone: "Asia/Riyadh",
    status: "active",
  },
  {
    id: "loc-jeddah",
    companyId: "comp-qa",
    code: "JED-01",
    nameAr: "فرع جدة الإقليمي",
    nameEn: "Jeddah Regional Branch",
    city: "جدة",
    country: "SA",
    address: "شارع التحلية - جدة",
    latitude: 21.5433,
    longitude: 39.1728,
    radiusMeters: 200,
    locationType: "branch",
    timezone: "Asia/Riyadh",
    status: "active",
  },
];

function createEmployee(overrides: Partial<EmployeeWithMetadata>): EmployeeWithMetadata {
  return {
    id: "emp-default",
    companyId: "comp-qa",
    employeeNo: "EMP-1000",
    firstNameAr: "أحمد",
    lastNameAr: "العتيبي",
    firstNameEn: "Ahmed",
    lastNameEn: "Alotaibi",
    email: "ahmed@company.sa",
    phone: "0500000001",
    nationalIdOrIqama: "1012345678",
    nationality: "سعودي",
    gender: "male",
    birthDate: "1990-05-10",
    maritalStatus: "married",
    subsidiaryId: "",
    departmentId: "dept-1",
    departmentName: "العمليات",
    jobTitleAr: "مهندس عمليات",
    jobTitleEn: "Operations Engineer",
    workLocationId: "loc-riyadh",
    workLocationName: "فرع الرياض الرئيسي",
    hireDate: "2023-01-15",
    contractType: "full_time",
    status: "active",
    completionScore: 95,
    basicSalary: 10000,
    housingAllowance: 2500,
    transportAllowance: 1000,
    otherAllowances: 0,
    totalSalary: 13500,
    bankName: "مصرف الراجحي",
    iban: "SA0380000000608010167519",
    ...overrides,
  };
}

// ============================================================================
// PART 1: COMPLIANCE EXPIRY RADAR ENGINE + PANEL + DOCUMENT VAULT
// ============================================================================
describe("Compliance Expiry Radar Engine (90 / 60 / 30 Days & Expired) + Document Vault", () => {
  it("classifies exact severity boundaries accurately (expired < 0, 0..30 critical, 31..60 warning, 61..90 upcoming, > 90 excluded)", () => {
    // Expired (< 0)
    expect(classifyExpirySeverity(-365)).toBe("expired");
    expect(classifyExpirySeverity(-15)).toBe("expired");
    expect(classifyExpirySeverity(-1)).toBe("expired");

    // Critical 30d (0..30 inclusive)
    expect(classifyExpirySeverity(0)).toBe("critical_30d");
    expect(classifyExpirySeverity(1)).toBe("critical_30d");
    expect(classifyExpirySeverity(15)).toBe("critical_30d");
    expect(classifyExpirySeverity(30)).toBe("critical_30d");

    // Warning 60d (31..60 inclusive)
    expect(classifyExpirySeverity(31)).toBe("warning_60d");
    expect(classifyExpirySeverity(45)).toBe("warning_60d");
    expect(classifyExpirySeverity(60)).toBe("warning_60d");

    // Upcoming 90d (61..90 inclusive)
    expect(classifyExpirySeverity(61)).toBe("upcoming_90d");
    expect(classifyExpirySeverity(75)).toBe("upcoming_90d");
    expect(classifyExpirySeverity(90)).toBe("upcoming_90d");

    // Outside 90-day horizon (> 90) or non-finite => excluded (null)
    expect(classifyExpirySeverity(91)).toBeNull();
    expect(classifyExpirySeverity(120)).toBeNull();
    expect(classifyExpirySeverity(365)).toBeNull();
    expect(classifyExpirySeverity(Number.NaN)).toBeNull();
    expect(classifyExpirySeverity(Number.POSITIVE_INFINITY)).toBeNull();

    // Custom maxWindowDays respected
    expect(classifyExpirySeverity(30, 30)).toBe("critical_30d");
    expect(classifyExpirySeverity(31, 30)).toBeNull();
    expect(classifyExpirySeverity(-5, 30)).toBe("expired");
  });

  it("normalizes strict ISO dates, computes exact UTC remaining days, and formats Arabic labels", () => {
    expect(normalizeIsoDate("2026-06-01")).toBe("2026-06-01");
    expect(normalizeIsoDate("2026-06-01T14:30:00Z")).toBe("2026-06-01");
    expect(normalizeIsoDate("2028-02-29")).toBe("2028-02-29"); // leap year valid
    expect(normalizeIsoDate("2026-02-29")).toBeNull(); // non-leap year invalid
    expect(normalizeIsoDate("2026-02-31")).toBeNull();
    expect(normalizeIsoDate("2026-13-01")).toBeNull();
    expect(normalizeIsoDate("")).toBeNull();
    expect(normalizeIsoDate(null)).toBeNull();

    expect(computeDaysRemaining("2026-05-31", REF_DATE)).toBe(-1);
    expect(computeDaysRemaining("2026-06-01", REF_DATE)).toBe(0);
    expect(computeDaysRemaining("2026-07-01", REF_DATE)).toBe(30);
    expect(computeDaysRemaining("2026-07-02", REF_DATE)).toBe(31);
    expect(computeDaysRemaining("2026-07-31", REF_DATE)).toBe(60);
    expect(computeDaysRemaining("2026-08-01", REF_DATE)).toBe(61);
    expect(computeDaysRemaining("2026-08-30", REF_DATE)).toBe(90);
    expect(computeDaysRemaining("2026-08-31", REF_DATE)).toBe(91);

    expect(formatExpiryDaysRemainingAr(-1)).toBe("منتهٍ منذ يوم واحد");
    expect(formatExpiryDaysRemainingAr(-2)).toBe("منتهٍ منذ يومين");
    expect(formatExpiryDaysRemainingAr(-5)).toBe("منتهٍ منذ 5 أيام");
    expect(formatExpiryDaysRemainingAr(-20)).toBe("منتهٍ منذ 20 يوماً");
    expect(formatExpiryDaysRemainingAr(0)).toBe("ينتهي اليوم");
    expect(formatExpiryDaysRemainingAr(1)).toBe("متبقي يوم واحد");
    expect(formatExpiryDaysRemainingAr(2)).toBe("متبقي يومان");
    expect(formatExpiryDaysRemainingAr(7)).toBe("متبقي 7 أيام");
    expect(formatExpiryDaysRemainingAr(45)).toBe("متبقي 45 يوماً");
  });

  it("scans nationalIdExpiry, passportExpiry, probationEndDate, contractEndDate (direct & metadata), excludes terminated employees, and scans branchDocuments & companyDocs", () => {
    const empActiveDirect = createEmployee({
      id: "emp-1",
      employeeNo: "EMP-101",
      firstNameAr: "سلمان",
      lastNameAr: "الحربي",
      nationality: "سعودي",
      identityType: "national_id",
      nationalIdOrIqama: "1045678901",
      workLocationId: "loc-riyadh",
      nationalIdExpiry: "2026-05-22", // -10d => expired
      passportNo: "P-901234",
      passportExpiry: "2026-06-01", // 0d => critical_30d
      probationEndDate: "2026-07-01", // +30d => critical_30d
      contractEndDate: "2026-07-02", // +31d => warning_60d
      qiwaContractNo: "QIWA-2026-771",
    });

    const empMetadataSnake = createEmployee({
      id: "emp-2",
      employeeNo: "EMP-102",
      firstNameAr: "طارق",
      lastNameAr: "السيد",
      nationality: "مصري",
      identityType: "iqama",
      nationalIdOrIqama: "2098765432",
      workLocationId: "loc-jeddah",
      nationalIdExpiry: "2026-07-31", // +60d => warning_60d
      passportNo: "A-551122",
      passportExpiry: "2026-08-31", // +91d => EXCLUDED (> 90)
      metadata: {
        contract_end_date: "2026-08-30", // +90d => upcoming_90d
        contract_number: "CONT-META-02",
      },
    });

    const empMetadataCamel = createEmployee({
      id: "emp-3",
      employeeNo: "EMP-103",
      firstNameAr: "نورة",
      lastNameAr: "الشمري",
      nationality: "سعودي",
      workLocationId: "",
      workLocationName: "",
      metadata: {
        contractEndDate: "2026-08-01", // +61d => upcoming_90d
      },
      customFields: {
        passport_expiry: "2026-06-16", // +15d => critical_30d
        passport_no: "KSA-8899",
      },
    });

    // Terminated employee — MUST BE COMPLETELY EXCLUDED even with expired documents
    const empTerminated = createEmployee({
      id: "emp-term",
      employeeNo: "EMP-999",
      firstNameAr: "مفصول",
      lastNameAr: "منتهي",
      status: "terminated",
      nationalIdExpiry: "2025-01-01",
      passportExpiry: "2026-06-05",
      probationEndDate: "2026-06-10",
      contractEndDate: "2026-06-15",
    });

    const directBranchDocs: CompanyBranchDocumentRecord[] = [
      {
        id: "bdoc-cr-hq",
        category: "cr",
        titleAr: "السجل التجاري الرئيسي",
        documentNumber: "1010555000",
        issuerAuthority: "وزارة التجارة",
        branchId: "company_hq",
        branchNameAr: "المقر الرئيسي",
        issueDate: "2021-05-01",
        expiryDate: "2026-05-27", // -5d => expired
        alertDaysBefore: 60,
      },
      {
        id: "bdoc-far-future",
        category: "baladiya",
        titleAr: "رخصة بلدي سارية بعيداً",
        documentNumber: "BLD-999",
        issuerAuthority: "أمانة الرياض",
        branchId: "loc-riyadh",
        branchNameAr: "فرع الرياض الرئيسي",
        issueDate: "2025-01-01",
        expiryDate: "2027-06-01", // +365d => EXCLUDED
        alertDaysBefore: 30,
      },
    ];

    const setupBranchDocs: CompanyBranchDocumentRecord[] = [
      // Duplicate ID of bdoc-cr-hq to verify deduplication
      directBranchDocs[0],
      {
        id: "bdoc-zatca-jed",
        category: "zatca_vat",
        titleAr: "شهادة ضريبة القيمة المضافة - جدة",
        documentNumber: "300012345600003",
        issuerAuthority: "هيئة الزكاة والضريبة والجمارك",
        branchId: "loc-jeddah",
        branchNameAr: "فرع جدة الإقليمي",
        issueDate: "2025-06-01",
        expiryDate: "2026-06-21", // +20d => critical_30d
        alertDaysBefore: 30,
      },
    ];

    const companyDocs: CompanyDocument[] = [
      {
        id: "cdoc-reg-1",
        titleAr: "لائحة تنظيم العمل المعتمدة",
        titleEn: "Approved Work Regulation",
        category: "regulation",
        version: "v2.4",
        expiryDate: "2026-07-16", // +45d => warning_60d
        fileUrl: "https://example.com/reg.pdf",
        visibilityScope: "all",
        requiresAcknowledgment: true,
        acknowledgedCount: 120,
        status: "active",
      },
      {
        id: "cdoc-no-expiry",
        titleAr: "دليل الموظف العام",
        titleEn: "Employee Handbook",
        category: "handbook",
        version: "v1.0",
        fileUrl: "https://example.com/handbook.pdf",
        visibilityScope: "all",
        requiresAcknowledgment: false,
        acknowledgedCount: 0,
        status: "active",
      },
      {
        id: "cdoc-archived",
        titleAr: "وثيقة مؤرشفة منتهية",
        titleEn: "Archived Policy",
        category: "policy",
        version: "v0.9",
        expiryDate: "2026-01-01", // expired, but archived => EXCLUDED
        fileUrl: "https://example.com/old.pdf",
        visibilityScope: "hr_only",
        requiresAcknowledgment: false,
        acknowledgedCount: 0,
        status: "archived",
      },
      {
        id: "cdoc-inactive",
        titleAr: "تعميم غير نشط",
        titleEn: "Inactive Announcement",
        category: "announcement",
        version: "v1.1",
        expiryDate: "2026-06-10", // critical, but inactive => EXCLUDED
        fileUrl: "https://example.com/inactive.pdf",
        visibilityScope: "all",
        requiresAcknowledgment: false,
        acknowledgedCount: 0,
        status: "inactive",
      },
    ];

    const summary = computeComplianceExpiryRadar({
      employees: [empActiveDirect, empMetadataSnake, empMetadataCamel, empTerminated],
      workLocations: mockWorkLocations,
      branchDocuments: directBranchDocs,
      basicDataSetupState: { branchDocuments: setupBranchDocs },
      companyDocs,
      companyNameAr: "شركة النخبة التقنية",
      referenceDateIso: REF_DATE,
    });

    expect(summary.referenceDate).toBe(REF_DATE);

    // Terminated employee must produce zero alerts
    expect(summary.items.some((i) => i.sourceEntityId === "emp-term")).toBe(false);
    // Archived & inactive company docs & >90d docs must be excluded
    expect(summary.items.some((i) => i.sourceEntityId === "cdoc-archived")).toBe(false);
    expect(summary.items.some((i) => i.sourceEntityId === "cdoc-inactive")).toBe(false);
    expect(summary.items.some((i) => i.sourceEntityId === "cdoc-no-expiry")).toBe(false);
    expect(summary.items.some((i) => i.sourceEntityId === "bdoc-far-future")).toBe(false);
    expect(summary.items.some((i) => i.id === "emp:emp-2:passport")).toBe(false);

    // Deduplicated branch document appears once
    expect(summary.items.filter((i) => i.id === "branch_doc:bdoc-cr-hq")).toHaveLength(1);

    // Verify exact expected items (11 total):
    // Expired (2): emp-1 iqama_id (-10), bdoc-cr-hq (-5)
    // Critical 30d (4): emp-1 passport (0), emp-3 passport (+15), bdoc-zatca-jed (+20), emp-1 probation (+30)
    // Warning 60d (3): emp-1 contract (+31), cdoc-reg-1 (+45), emp-2 iqama_id (+60)
    // Upcoming 90d (2): emp-3 contract (+61), emp-2 contract (+90)
    expect(summary.totalAlerts).toBe(11);
    expect(summary.expiredCount).toBe(2);
    expect(summary.critical30Count).toBe(4);
    expect(summary.warning60Count).toBe(3);
    expect(summary.upcoming90Count).toBe(2);

    expect(summary.byCategory).toEqual({
      iqama_id: 2,
      passport: 2,
      probation: 1,
      contract: 3,
      branch_license: 3,
    });

    // Verify specific extracted fields for direct vs metadata/customFields & branch/company docs
    const directContract = summary.items.find((i) => i.id === "emp:emp-1:contract")!;
    expect(directContract.severity).toBe("warning_60d");
    expect(directContract.daysRemaining).toBe(31);
    expect(directContract.documentNumber).toBe("QIWA-2026-771");
    expect(directContract.branchNameAr).toBe("فرع الرياض الرئيسي");

    const metaSnakeContract = summary.items.find((i) => i.id === "emp:emp-2:contract")!;
    expect(metaSnakeContract.severity).toBe("upcoming_90d");
    expect(metaSnakeContract.daysRemaining).toBe(90);
    expect(metaSnakeContract.documentNumber).toBe("CONT-META-02");
    expect(metaSnakeContract.branchNameAr).toBe("فرع جدة الإقليمي");

    const metaCamelContract = summary.items.find((i) => i.id === "emp:emp-3:contract")!;
    expect(metaCamelContract.severity).toBe("upcoming_90d");
    expect(metaCamelContract.daysRemaining).toBe(61);
    expect(metaCamelContract.branchId).toBe("unassigned");
    expect(metaCamelContract.branchNameAr).toBe("غير مرتبط بفرع");

    const customPassport = summary.items.find((i) => i.id === "emp:emp-3:passport")!;
    expect(customPassport.severity).toBe("critical_30d");
    expect(customPassport.daysRemaining).toBe(15);
    expect(customPassport.documentNumber).toBe("KSA-8899");

    const saudiIdItem = summary.items.find((i) => i.id === "emp:emp-1:iqama_id")!;
    expect(saudiIdItem.categoryLabelAr).toBe("الهوية الوطنية");
    const expatIqamaItem = summary.items.find((i) => i.id === "emp:emp-2:iqama_id")!;
    expect(expatIqamaItem.categoryLabelAr).toBe("الإقامة (هوية مقيم)");

    const companyDocItem = summary.items.find((i) => i.id === "company_doc:cdoc-reg-1")!;
    expect(companyDocItem.sourceType).toBe("company_doc");
    expect(companyDocItem.category).toBe("branch_license");
    expect(companyDocItem.severity).toBe("warning_60d");
    expect(companyDocItem.daysRemaining).toBe(45);
    expect(companyDocItem.branchId).toBe("company_hq");
    expect(companyDocItem.branchNameAr).toContain("شركة النخبة التقنية");

    // Branch breakdown sums must equal totalAlerts
    const breakdownSum = summary.branchBreakdown.reduce((acc, b) => acc + b.total, 0);
    expect(breakdownSum).toBe(summary.totalAlerts);
  });

  it("sorts items strictly by urgency (most overdue first, with category priority tie-breaker) and filters accurately via filterComplianceExpiryItems", () => {
    // Employee with 4 documents expiring on the exact same day (+5d) plus a branch license on the same day (+5d)
    const tieEmployee = createEmployee({
      id: "emp-tie",
      employeeNo: "EMP-200",
      firstNameAr: "فهد",
      lastNameAr: "الدوسري",
      workLocationId: "loc-riyadh",
      nationalIdExpiry: "2026-06-06", // +5d (priority 1: iqama_id)
      passportExpiry: "2026-06-06", // +5d (priority 3: passport)
      contractEndDate: "2026-06-06", // +5d (priority 4: contract)
      probationEndDate: "2026-06-06", // +5d (priority 5: probation)
    });

    const overdueEmployee = createEmployee({
      id: "emp-urgent",
      employeeNo: "EMP-201",
      firstNameAr: "خالد",
      lastNameAr: "المطيري",
      workLocationId: "loc-jeddah",
      nationalIdOrIqama: "2111222333",
      nationalIdExpiry: "2026-05-01", // -31d (most urgent)
      passportExpiry: "2026-07-20", // +49d (warning_60d)
      contractEndDate: "2026-08-15", // +75d (upcoming_90d)
    });

    const tieBranchDoc: CompanyBranchDocumentRecord = {
      id: "bdoc-tie",
      category: "gosi",
      titleAr: "شهادة التأمينات",
      documentNumber: "GOSI-777",
      issuerAuthority: "التأمينات الاجتماعية",
      branchId: "loc-riyadh",
      branchNameAr: "فرع الرياض الرئيسي",
      issueDate: "2025-06-06",
      expiryDate: "2026-06-06", // +5d (priority 2: branch_license)
      alertDaysBefore: 30,
    };

    const summary = computeComplianceExpiryRadar({
      employees: [tieEmployee, overdueEmployee],
      workLocations: mockWorkLocations,
      branchDocuments: [tieBranchDoc],
      referenceDateIso: REF_DATE,
    });

    // Strictly ascending daysRemaining
    for (let i = 1; i < summary.items.length; i++) {
      expect(summary.items[i].daysRemaining).toBeGreaterThanOrEqual(
        summary.items[i - 1].daysRemaining,
      );
    }

    // Most urgent item is first (-31d)
    expect(summary.items[0].id).toBe("emp:emp-urgent:iqama_id");
    expect(summary.items[0].daysRemaining).toBe(-31);

    // Same-day (+5d) tie-breaker order: iqama_id -> branch_license -> passport -> contract -> probation
    const sameDayItems: ComplianceExpiryAlertItem[] = summary.items.filter(
      (item) => item.daysRemaining === 5,
    );
    expect(sameDayItems.map((i) => i.category)).toEqual([
      "iqama_id",
      "branch_license",
      "passport",
      "contract",
      "probation",
    ]);

    // Filter by window (short aliases & canonical severity names)
    expect(filterComplianceExpiryItems(summary.items, { window: "all" })).toHaveLength(
      summary.items.length,
    );
    expect(filterComplianceExpiryItems(summary.items, { window: "expired" })).toHaveLength(1);
    const critShort = filterComplianceExpiryItems(summary.items, { window: "30d" });
    const critFull = filterComplianceExpiryItems(summary.items, { window: "critical_30d" });
    expect(critShort).toHaveLength(5);
    expect(critShort.map((i) => i.id)).toEqual(critFull.map((i) => i.id));

    const warnShort = filterComplianceExpiryItems(summary.items, { window: "60d" });
    const warnFull = filterComplianceExpiryItems(summary.items, { window: "warning_60d" });
    expect(warnShort).toHaveLength(1);
    expect(warnShort.map((i) => i.id)).toEqual(warnFull.map((i) => i.id));

    const upShort = filterComplianceExpiryItems(summary.items, { window: "90d" });
    const upFull = filterComplianceExpiryItems(summary.items, { window: "upcoming_90d" });
    expect(upShort).toHaveLength(1);
    expect(upShort.map((i) => i.id)).toEqual(upFull.map((i) => i.id));

    // Filter by category
    const licenseOnly = filterComplianceExpiryItems(summary.items, {
      category: "branch_license",
    });
    expect(licenseOnly).toHaveLength(1);
    expect(licenseOnly[0].id).toBe("branch_doc:bdoc-tie");

    // Filter by branchId
    const jeddahOnly = filterComplianceExpiryItems(summary.items, { branchId: "loc-jeddah" });
    expect(jeddahOnly).toHaveLength(3);
    expect(jeddahOnly.every((i) => i.branchId === "loc-jeddah")).toBe(true);

    // Filter by search (document number, Arabic owner name, issuer authority)
    expect(filterComplianceExpiryItems(summary.items, { search: "GOSI-777" })).toHaveLength(1);
    expect(filterComplianceExpiryItems(summary.items, { search: "المطيري" })).toHaveLength(3);
    expect(filterComplianceExpiryItems(summary.items, { search: "2111222333" })).toHaveLength(1);

    // Combined filters
    const combined = filterComplianceExpiryItems(summary.items, {
      window: "critical_30d",
      category: "passport",
      branchId: "loc-riyadh",
      search: "الدوسري",
    });
    expect(combined).toHaveLength(1);
    expect(combined[0].id).toBe("emp:emp-tie:passport");
  });

  it("verifies ComplianceExpiryRadarPanel testids and ?tab=radar wiring inside DocumentVaultView", () => {
    const radarPanelSource = readFileSync(
      resolve(process.cwd(), "src/components/documents/ComplianceExpiryRadarPanel.tsx"),
      "utf8",
    );
    const documentVaultSource = readFileSync(
      resolve(process.cwd(), "src/components/documents/DocumentVaultView.tsx"),
      "utf8",
    );

    // ComplianceExpiryRadarPanel contract
    expect(radarPanelSource).toContain('data-testid="compliance-expiry-radar-panel"');
    expect(radarPanelSource).toContain('data-testid="expiry-radar-export-btn"');
    expect(radarPanelSource).toContain("computeComplianceExpiryRadar");
    expect(radarPanelSource).toContain("filterComplianceExpiryItems");

    // DocumentVaultView ?tab=radar integration contract
    expect(documentVaultSource).toContain(
      'import { ComplianceExpiryRadarPanel } from "./ComplianceExpiryRadarPanel"',
    );
    expect(documentVaultSource).toContain('"radar"');
    expect(documentVaultSource).toContain('new URLSearchParams(window.location.search).get("tab")');
    expect(documentVaultSource).toContain('url.searchParams.set("tab", nextTab)');
    expect(documentVaultSource).toContain('data-testid="documents-tab-radar"');
    expect(documentVaultSource).toContain('mainTab === "radar"');
    expect(documentVaultSource).toContain("<ComplianceExpiryRadarPanel />");
  });
});

// ============================================================================
// PART 2: EMPLOYEE SELF-SERVICE (EssMobileView.tsx)
// ============================================================================
describe("ESS Portal Live Loan Policy, Branch GPS & Dynamic Payslip Branding (EssMobileView)", () => {
  const essSource = readFileSync(
    resolve(process.cwd(), "src/components/ess/EssMobileView.tsx"),
    "utf8",
  );

  it("exposes required ESS loan policy, blockers, and assigned branch GPS testids and wires domain engines", () => {
    expect(essSource).toContain('data-testid="ess-loan-policy-preview"');
    expect(essSource).toContain('data-testid="ess-loan-policy-blockers"');
    expect(essSource).toContain('data-testid="ess-assigned-branch-gps-badge"');

    // Imported and called live
    expect(essSource).toMatch(/import[\s\S]*evaluateEmployeeLoanAgainstPolicy/);
    expect(essSource).toMatch(/import[\s\S]*computeBranchLoanBudgetSummary/);
    expect(essSource).toContain("evaluateEmployeeLoanAgainstPolicy({");
    expect(essSource).toContain("computeBranchLoanBudgetSummary(");
  });

  it("removes hardcoded legacy company branding from ESS payslip printing and uses dynamic company name", () => {
    expect(essSource).not.toContain("مدار إكس لحلول رأس المال البشري");
    expect(essSource).toContain("dynamicCompanyName");
    expect(essSource).toContain("company?.legalNameAr");
    expect(essSource).toContain("renderPrintDocument(");
  });

  it("evaluates ESS loan requests consistently against policy caps, Art. 93 deduction limit, and branch loan budget", () => {
    const personalPolicy = DEFAULT_LOAN_POLICY_PRESETS.find((p) => p.id === "ln_personal")!;
    const refDate = new Date("2026-06-01T00:00:00Z");

    // Eligible request
    const eligible = evaluateEmployeeLoanAgainstPolicy({
      policy: personalPolicy,
      employeeBasicSalary: 10000,
      employeeGrossSalary: 14000,
      hireDate: "2024-01-01",
      activeLoansCount: 0,
      requestedAmount: 18000,
      requestedInstallments: 12,
      employeeId: "emp-ess-1",
      guarantorEmployeeId: "emp-guarantor-2",
      referenceDate: refDate,
    });
    expect(eligible.isEligible).toBe(true);
    expect(eligible.blockers).toHaveLength(0);
    expect(eligible.monthlyInstallment).toBe(1500);

    // Blocked request (short service + exceeds max cap + self-guarantor + duplicate active loan)
    const blocked = evaluateEmployeeLoanAgainstPolicy({
      policy: personalPolicy,
      employeeBasicSalary: 8000,
      employeeGrossSalary: 10000,
      hireDate: "2026-04-01",
      activeLoansCount: 1,
      requestedAmount: 35000,
      requestedInstallments: 6,
      employeeId: "emp-ess-1",
      guarantorEmployeeId: "emp-ess-1",
      referenceDate: refDate,
    });
    expect(blocked.isEligible).toBe(false);
    expect(blocked.blockers.length).toBeGreaterThanOrEqual(4);

    // Branch loan budget summary used by ESS hard-stop enforcement
    const budgetRows = computeBranchLoanBudgetSummary(
      [
        {
          id: "bud-ruh-2026",
          fiscalYear: 2026,
          branchId: "loc-riyadh",
          branchNameAr: "فرع الرياض الرئيسي",
          allocatedBudget: 50000,
          alertThresholdPercent: 80,
          enforceHardStop: true,
          status: "open",
        },
      ],
      [
        { employeeId: "emp-ess-1", principalAmount: 42000, status: "active", startDate: "2026-02-01" },
      ],
      [{ id: "emp-ess-1", workLocationId: "loc-riyadh", workLocationName: "فرع الرياض الرئيسي" }],
    );

    expect(budgetRows).toHaveLength(1);
    expect(budgetRows[0].usedAmount).toBe(42000);
    expect(budgetRows[0].remainingAmount).toBe(8000);
    expect(budgetRows[0].utilizationPercent).toBe(84);
    expect(budgetRows[0].isNearLimit).toBe(true);
    // An 18,000 SAR request exceeds the 8,000 SAR remaining hard-stop balance
    expect(18000 > budgetRows[0].remainingAmount && budgetRows[0].budget.enforceHardStop).toBe(true);
  });
});

// ============================================================================
// PART 3: EXECUTIVE COMPLIANCE OVERVIEW CARD + DASHBOARD INTEGRATION
// ============================================================================
describe("Dashboard Executive Compliance Overview Card & Navigation Links", () => {
  const execCardSource = readFileSync(
    resolve(process.cwd(), "src/components/dashboard/ExecutiveComplianceOverviewCard.tsx"),
    "utf8",
  );
  const dashboardViewSource = readFileSync(
    resolve(process.cwd(), "src/components/dashboard/DashboardView.tsx"),
    "utf8",
  );

  it("verifies testids, domain engine wiring, all 5 quick navigation links, and mounting inside DashboardView", () => {
    // Container & 5 KPI action buttons
    expect(execCardSource).toContain('data-testid="executive-compliance-overview-card"');
    expect(execCardSource).toContain('data-testid="exec-overview-btn-labor-law"');
    expect(execCardSource).toContain('data-testid="exec-overview-btn-branches"');
    expect(execCardSource).toContain('data-testid="exec-overview-btn-payroll"');
    expect(execCardSource).toContain('data-testid="exec-overview-btn-gosi"');
    expect(execCardSource).toContain('data-testid="exec-overview-btn-docs-radar"');

    // Domain engine imports & invocations
    expect(execCardSource).toContain("auditSystemAgainstLaborLaw");
    expect(execCardSource).toContain("computeMultiBranchExecutiveAnalytics");
    expect(execCardSource).toContain("evaluatePayrollGosiSummary");

    // All 5 quick navigation destinations
    expect(execCardSource).toContain('to: "/regulations-setup"');
    expect(execCardSource).toContain('screen: "labor_law_auto_setup"');

    expect(execCardSource).toContain('to: "/reports"');
    expect(execCardSource).toContain('tab: "branches"');

    expect(execCardSource).toContain('to: "/payroll"');

    expect(execCardSource).toContain('screen: "deductions_regulation"');

    expect(execCardSource).toContain('to: "/documents"');
    expect(execCardSource).toContain('tab: "radar"');

    // DashboardView integration
    expect(dashboardViewSource).toContain(
      'import { ExecutiveComplianceOverviewCard } from "./ExecutiveComplianceOverviewCard"',
    );
    expect(dashboardViewSource).toContain("<ExecutiveComplianceOverviewCard />");
  });

  it("produces coherent live executive metrics across Labor Law audit, Multi-Branch analytics, and GOSI 2024-2028 summary", () => {
    const company: CompanyProfile = {
      id: "comp-qa",
      legalNameAr: "شركة النخبة التقنية",
      legalNameEn: "Elite Tech Co.",
      code: "ELITE",
      entityType: "limited_liability",
      taxNumber: "300012345600003",
      crNumber: "1010555000",
      country: "المملكة العربية السعودية",
      currency: "SAR",
      timezone: "Asia/Riyadh",
      headquartersAddress: "الرياض",
      fiscalYearStartMonth: 1,
    };

    const baseSetup = createDefaultBasicDataSetupState(company.legalNameAr, company.crNumber);
    const compliantSetup = buildLaborLawCompliantSetupState(
      baseSetup,
      "SA",
      LABOR_LAW_PILLARS.map((p) => p.id),
    );

    const leaves: LeaveTypePolicy[] = COUNTRY_LABOR_LAW_BLUEPRINTS.SA.statutoryLeaves.map(
      (leave, idx) => ({
        ...leave,
        id: `sa-lt-${idx + 1}`,
        code: leave.code || `SA_${idx + 1}`,
        nameEn: leave.nameEn || leave.nameAr,
        color: leave.color || "#0ea5e9",
        status: "active",
      }),
    );
    const shifts: ShiftDefinition[] = [
      { ...COUNTRY_LABOR_LAW_BLUEPRINTS.SA.defaultShift, id: "sa-shift-default" },
    ];

    const employees: Employee[] = [
      createEmployee({
        id: "exec-emp-1",
        nationality: "سعودي",
        hireDate: "2022-03-01", // legacy Saudi GOSI cohort
        basicSalary: 12000,
        housingAllowance: 3000,
        totalSalary: 16000,
        workLocationId: "loc-riyadh",
        nationalIdExpiry: "2026-06-20", // within 90d
      }),
      createEmployee({
        id: "exec-emp-2",
        nationality: "سعودي",
        hireDate: "2025-09-01", // new_1445 gradual GOSI cohort
        basicSalary: 8000,
        housingAllowance: 2000,
        totalSalary: 11000,
        workLocationId: "loc-jeddah",
        nationalIdExpiry: "2029-12-31",
      }),
      createEmployee({
        id: "exec-emp-3",
        nationality: "مصري",
        hireDate: "2024-02-01", // non-Saudi (0% emp / 2% employer)
        basicSalary: 6000,
        housingAllowance: 1500,
        totalSalary: 8500,
        workLocationId: "loc-jeddah",
        nationalIdExpiry: "2026-07-15", // within 90d
      }),
    ];

    const audit = auditSystemAgainstLaborLaw({
      countryCode: "SA",
      company,
      leaveTypes: leaves,
      shifts,
      basicDataSetupState: compliantSetup,
    });
    expect(audit.scorePercent).toBe(100);
    expect(audit.compliantCount).toBe(audit.totalPillars);

    const branchAnalytics = computeMultiBranchExecutiveAnalytics({
      workLocations: mockWorkLocations,
      employees,
      loans: [],
      basicDataSetupState: compliantSetup,
      referenceDateIso: REF_DATE,
    });
    expect(branchAnalytics.totalBranches).toBe(2);
    expect(branchAnalytics.activeBranchesWithStaff).toBe(2);
    expect(branchAnalytics.totalEmployees).toBe(3);
    expect(branchAnalytics.totalSaudi).toBe(2);
    expect(branchAnalytics.overallSaudizationPct).toBeCloseTo(66.7, 1);
    expect(branchAnalytics.totalMonthlyGross).toBe(35500);
    expect(branchAnalytics.totalExpiringDocs90Days).toBe(2);

    const gosi = evaluatePayrollGosiSummary(
      employees,
      compliantSetup.gosiSchedule,
      "2026-12-28",
    );
    expect(gosi.activeEmployeesCount).toBe(3);
    expect(gosi.legacySaudiCount).toBe(1);
    expect(gosi.newSaudiCount).toBe(1);
    expect(gosi.nonSaudiCount).toBe(1);
    expect(gosi.activeNewTierEmployeeRate).toBe(10.75);
    expect(gosi.activeNewTierEmployerRate).toBe(12.75);
    expect(gosi.totalCombinedGosi).toBeCloseTo(gosi.totalEmployeeGosi + gosi.totalEmployerGosi, 2);
  });
});
