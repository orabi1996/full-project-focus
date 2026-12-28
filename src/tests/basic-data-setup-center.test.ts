// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACCOUNT_LINKING_TABS,
  BASIC_DATA_GROUPS,
  BASIC_DATA_SCREENS,
  BASIC_LOOKUP_MENU_ITEMS,
  BASIC_LOOKUP_TOP_TABS,
  DEFAULT_BANK_COMMISSION_PRESETS,
  DEFAULT_DEDUCTIONS_REGULATION_PRESETS,
  DEFAULT_EARNINGS_REGULATION_PRESETS,
  DEFAULT_GL_ACCOUNT_PRESETS,
  DEFAULT_GOSI_GRADUAL_STEPS,
  DEFAULT_LOAN_APPROVAL_STAGE_PRESETS,
  DEFAULT_LOAN_POLICY_PRESETS,
  DEFAULT_LOAN_TYPE_PRESETS,
  DEFAULT_SUSPENSION_REASON_PRESETS,
  GENERAL_PROGRAM_TABS,
  REGULATIONS_SETUP_SCREENS,
  VALID_BASIC_DATA_SCREENS,
  VALID_REGULATIONS_SCREENS,
  buildFiscalYear,
  buildLoanInstallmentOptions,
  computeAccountLinkingReadiness,
  computeBranchHeadcountRows,
  computeBranchLoanBudgetSummary,
  computeEarningPreviewAmount,
  computeLoanMaxPreviewAmount,
  createDefaultAccountLinkingConfig,
  createDefaultBasicDataLookups,
  createDefaultBasicDataSetupState,
  createDefaultGeneralProgramSettings,
  createDefaultGosiGradualScheduleConfig,
  createStandardSocpaAccountLinkingConfig,
  evaluateDocumentExpiryStatus,
  evaluateEmployeeLoanAgainstPolicy,
  formatIdValidationRuleAr,
  getBasicDataStorageKey,
  getGosiStepTotals,
  isValidBasicDataScreen,
  isValidRegulationScreen,
  loadBasicDataSetupState,
  mapLoanCategoryToBackendType,
  resolveEmployeeGosiContribution,
  saveBasicDataSetupState,
  testIdNumberAgainstRule,
} from "../lib/domains/setup/basic-data-setup-store";
import type { Employee, WorkLocation } from "../types";

const centerSource = readFileSync(
  resolve(process.cwd(), "src/components/setup/BasicDataSetupCenter.tsx"),
  "utf8",
);
const setupDashboardSource = readFileSync(
  resolve(process.cwd(), "src/components/setup/SetupDashboard.tsx"),
  "utf8",
);
const sidebarSource = readFileSync(
  resolve(process.cwd(), "src/components/layout/AppSidebar.tsx"),
  "utf8",
);

describe("System Settings — Basic Data Setup (تهيئة البيانات الأساسية)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("defines the exact 3 Basic Data groups (10 screens) cleanly separated from standalone Regulations Setup (11 screens)", () => {
    expect(BASIC_DATA_GROUPS.map((g) => g.titleAr)).toEqual([
      "تهيئة البيانات الأساسية",
      "تهيئة بيانات الشركات والأفرع",
      "إعدادات أخرى",
    ]);

    expect(BASIC_DATA_SCREENS.map((s) => s.titleAr)).toEqual([
      "التهيئة العامة للبرنامج",
      "تهيئة البيانات الأساسية",
      "تهيئة ربط الحسابات",
      "تهيئة بيانات الشركة",
      "الهيكل التنظيمي والمقار والفروع",
      "مستندات الشركة والأفرع",
      "تهيئة السنوات والشهور",
      "تهيئة الكفلاء",
      "تهيئة أسباب الإيقاف",
      "تحديد أعداد الموظفين في الفروع",
    ]);

    const groupedScreens = BASIC_DATA_GROUPS.flatMap((g) => g.screens);
    expect(groupedScreens).toHaveLength(VALID_BASIC_DATA_SCREENS.length);
    expect(new Set(groupedScreens).size).toBe(10);

    expect(REGULATIONS_SETUP_SCREENS.map((s) => s.titleAr)).toEqual([
      "التهيئة التلقائية بقانون العمل",
      "لائحة الاستحقاقات",
      "لائحة الاستقطاعات",
      "تهيئة العمولات البنكية",
      "لائحة الإجازات",
      "لائحة جداول الدوام",
      "تهيئة السلف",
      "لائحة المصروفات والانتداب",
      "لائحة العهد والوثائق",
      "لائحة التهيئة وفترة التجربة",
      "تهيئة سلاسل الموافقات",
    ]);
    expect(VALID_REGULATIONS_SCREENS).toHaveLength(11);

    expect(isValidBasicDataScreen("general_program_settings")).toBe(true);
    expect(isValidBasicDataScreen("org_structure")).toBe(true);
    expect(isValidBasicDataScreen("sponsors_setup")).toBe(true);
    expect(isValidBasicDataScreen("branch_headcount_limits")).toBe(true);
    expect(isValidBasicDataScreen("earnings_regulation")).toBe(false);
    expect(isValidBasicDataScreen("invalid_key")).toBe(false);

    expect(isValidRegulationScreen("labor_law_auto_setup")).toBe(true);
    expect(isValidRegulationScreen("earnings_regulation")).toBe(true);
    expect(isValidRegulationScreen("deductions_regulation")).toBe(true);
    expect(isValidRegulationScreen("bank_commissions_setup")).toBe(true);
    expect(isValidRegulationScreen("leaves_setup")).toBe(true);
    expect(isValidRegulationScreen("work_groups_setup")).toBe(true);
    expect(isValidRegulationScreen("loans_setup")).toBe(true);
    expect(isValidRegulationScreen("expenses_setup")).toBe(true);
    expect(isValidRegulationScreen("assets_docs_setup")).toBe(true);
    expect(isValidRegulationScreen("onboarding_probation_setup")).toBe(true);
    expect(isValidRegulationScreen("approval_chains_setup")).toBe(true);
    expect(isValidRegulationScreen("company_profile")).toBe(false);
  });

  it("auto-generates 12 accurate monthly periods for any fiscal year including leap years", () => {
    const fy2028 = buildFiscalYear(2028, 3);
    expect(fy2028.year).toBe(2028);
    expect(fy2028.months).toHaveLength(12);
    expect(fy2028.months[1].endDate).toBe("2028-02-29");
    expect(fy2028.months[2].isCurrent).toBe(true);
    expect(fy2028.months[11].periodCode).toBe("2028-12");
    expect(fy2028.months[11].endDate).toBe("2028-12-31");
  });

  it("ships Saudi ERP GL account presets and Saudi Labor Law suspension reason presets", () => {
    expect(DEFAULT_GL_ACCOUNT_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(DEFAULT_GL_ACCOUNT_PRESETS.some((g) => g.entrySide === "debit")).toBe(true);
    expect(DEFAULT_GL_ACCOUNT_PRESETS.some((g) => g.entrySide === "credit")).toBe(true);

    expect(DEFAULT_SUSPENSION_REASON_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(
      DEFAULT_SUSPENSION_REASON_PRESETS.some(
        (r) => r.category === "termination_art80" && r.eosbImpact === "none",
      ),
    ).toBe(true);
    expect(
      DEFAULT_SUSPENSION_REASON_PRESETS.some(
        (r) => r.category === "contract_end_art84" && r.eosbImpact === "full",
      ),
    ).toBe(true);
  });

  it("classifies company and branch document expiry dates accurately", () => {
    const ref = new Date("2026-06-01T00:00:00");
    expect(evaluateDocumentExpiryStatus("2026-05-15", 30, ref).status).toBe("expired");
    expect(evaluateDocumentExpiryStatus("2026-06-20", 30, ref).status).toBe("expiring_soon");
    expect(evaluateDocumentExpiryStatus("2026-12-01", 30, ref).status).toBe("valid");
    expect(evaluateDocumentExpiryStatus("", 30, ref).status).toBe("no_expiry");
  });

  it("computes branch headcount quotas, actuals, Saudization %, vacancies, and over-quota alerts", () => {
    const locations = [
      { id: "loc_ruh", nameAr: "فرع الرياض", city: "الرياض" },
      { id: "loc_jed", nameAr: "فرع جدة", city: "جدة" },
    ] as WorkLocation[];

    const employees = [
      { id: "e1", status: "active", workLocationId: "loc_ruh", nationality: "سعودي" },
      { id: "e2", status: "active", workLocationId: "loc_ruh", nationality: "مصري" },
      { id: "e3", status: "active", workLocationId: "loc_ruh", nationality: "سعودي" },
      { id: "e4", status: "terminated", workLocationId: "loc_ruh", nationality: "أردني" },
      { id: "e5", status: "active", workLocationId: "loc_jed", nationality: "سعودي" },
    ] as Employee[];

    const rows = computeBranchHeadcountRows(locations, employees, [
      {
        branchId: "loc_ruh",
        branchNameAr: "فرع الرياض",
        city: "الرياض",
        plannedHeadcount: 2,
        targetSaudiPercent: 50,
        monthlyBudgetCap: 50000,
        enforceHardStop: true,
      },
      {
        branchId: "loc_jed",
        branchNameAr: "فرع جدة",
        city: "جدة",
        plannedHeadcount: 5,
        targetSaudiPercent: 40,
        monthlyBudgetCap: 80000,
        enforceHardStop: false,
      },
    ]);

    const riyadh = rows.find((r) => r.branchId === "loc_ruh")!;
    expect(riyadh.actualHeadcount).toBe(3); // excludes terminated e4
    expect(riyadh.isOverQuota).toBe(true);
    expect(riyadh.remainingVacancies).toBe(-1);
    expect(riyadh.actualSaudiPercent).toBe(67);
    expect(riyadh.meetsSaudiTarget).toBe(true);

    const jeddah = rows.find((r) => r.branchId === "loc_jed")!;
    expect(jeddah.actualHeadcount).toBe(1);
    expect(jeddah.isOverQuota).toBe(false);
    expect(jeddah.remainingVacancies).toBe(4);
    expect(jeddah.occupancyPercent).toBe(20);
  });

  it("isolates persisted basic data setup strictly per company tenant", () => {
    const stateA = createDefaultBasicDataSetupState("شركة أ", "1010111111");
    stateA.sponsors.push({
      id: "sp_a_only",
      code: "KAF-A",
      nameAr: "كفيل خاص بالشركة أ",
      unifiedNumber: "7001111111",
      sponsorType: "sister_company",
      maxVisaQuota: 20,
      isActive: true,
    });
    saveBasicDataSetupState("company_A", stateA);

    const loadedA = loadBasicDataSetupState("company_A", "شركة أ", "1010111111");
    const loadedB = loadBasicDataSetupState("company_B", "شركة ب", "1010222222");

    expect(getBasicDataStorageKey("company_A")).not.toBe(getBasicDataStorageKey("company_B"));
    expect(loadedA.sponsors.some((s) => s.id === "sp_a_only")).toBe(true);
    expect(loadedB.sponsors.some((s) => s.id === "sp_a_only")).toBe(false);
  });

  it("keeps BasicDataSetupCenter cleanly separated on its own /basic-data-setup route with side-menu layout", () => {
    const routeSource = readFileSync(
      resolve(process.cwd(), "src/routes/_authenticated/basic-data-setup.tsx"),
      "utf8",
    );
    expect(routeSource).toContain('createFileRoute("/_authenticated/basic-data-setup")');
    expect(routeSource).toContain("<BasicDataSetupCenter");
    expect(setupDashboardSource).not.toContain("<BasicDataSetupCenter");
    expect(centerSource).toContain('data-testid="basic-data-setup-center"');
    expect(centerSource).toContain('data-testid="basic-data-side-menu"');
    expect(centerSource).toContain('data-testid="basic-data-layout-toggle"');
    expect(centerSource).toContain("<CompanyProfilePanel />");
    expect(sidebarSource).toContain("إعدادات النظام");
    expect(sidebarSource).toContain("تهيئة البيانات الأساسية");
    expect(sidebarSource).toContain("basic_data_setup");
  });

  it("includes all 9 General Program Settings sub-tabs with exact defaults and tenant persistence", () => {
    expect(GENERAL_PROGRAM_TABS.map((t) => t.titleAr)).toEqual([
      "تهيئة البريد الالكتروني",
      "اعدادات أنشاء الأيميلات",
      "اعدادات شاشة الموظف",
      "اعدادات المسائلات للحضور والانصراف",
      "اخرى",
      "الاشعارات",
      "اعدادات مسارات البرامج",
      "تهيئة البنك",
      "إعدادات الطلبات",
    ]);

    const defaults = createDefaultGeneralProgramSettings();
    expect(defaults.emailConfig.port).toBe(587);
    expect(defaults.attendanceInquiries.autoCloseAfterHours).toBe(72);
    expect(defaults.otherRules.maxDeductionDays).toBe(30);
    expect(defaults.otherRules.visaAnnualLeaveDays).toBe(60);
    expect(defaults.notifications.mobileCheckIntervalSeconds).toBe(15);
    expect(defaults.notifications.mobileMaxDelayMinutes).toBe(10);
    expect(defaults.bankSetup.bankAccountLength).toBe(24);
    expect(defaults.bankSetup.bankCountryType).toBe("saudi");
    expect(defaults.requestsSettings.minMinutesBetweenTwoPunches).toBe(5);

    const state = createDefaultBasicDataSetupState("شركة س", "1010123456");
    state.generalProgram.bankSetup.bankCountryType = "egyptian";
    state.generalProgram.employeeScreen.requireEnglishName = true;
    state.generalProgram.programPaths.showBioTimeScreens = false;
    saveBasicDataSetupState("tenant_gp", state);

    const reloaded = loadBasicDataSetupState("tenant_gp");
    expect(reloaded.generalProgram.bankSetup.bankCountryType).toBe("egyptian");
    expect(reloaded.generalProgram.employeeScreen.requireEnglishName).toBe(true);
    expect(reloaded.generalProgram.programPaths.showBioTimeScreens).toBe(false);

    const panelSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/GeneralProgramSettingsPanel.tsx"),
      "utf8",
    );
    expect(panelSource).toContain('data-testid="general-program-settings-panel"');
    expect(panelSource).toContain('data-testid="general-program-save-btn"');
    expect(centerSource).toContain("<GeneralProgramSettingsPanel");
  });

  it("defines all 4 Basic Data lookup top tabs and all 9 work_data dictionaries matching screenshots", () => {
    expect(BASIC_LOOKUP_TOP_TABS.map((t) => t.titleAr)).toEqual([
      "اعدادات بيانات العمل",
      "اعدادات اساسية",
      "اعدادات العقود والمستندات والمؤهلات",
      "شركه التامين",
    ]);

    const workDataItems = BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === "work_data");
    expect(workDataItems.map((m) => m.titleAr)).toEqual([
      "المسار",
      "القسم الرئيسي",
      "الأقسام",
      "المستويات الوظيفية",
      "الفئة الوظيفية",
      "التخصص",
      "القطاع",
      "الوظيفه الحاليه",
      "المسمي الوظيفي",
    ]);

    const jobLevelMeta = workDataItems.find((m) => m.key === "jobLevels")!;
    expect(jobLevelMeta.hasLinkedLeaves).toBe(true);
    expect(jobLevelMeta.hasLevelType).toBe(true);

    const jobCategoryMeta = workDataItems.find((m) => m.key === "jobCategories")!;
    expect(jobCategoryMeta.hasLinkedLeaves).toBe(true);

    const lookups = createDefaultBasicDataLookups();
    expect(lookups.tracks.length).toBeGreaterThanOrEqual(3);
    expect(lookups.jobLevels[0].linkedLeaves?.length).toBeGreaterThan(0);

    const state = createDefaultBasicDataSetupState("شركة ص");
    state.basicLookups.tracks.unshift({ id: "trk_custom", nameAr: "مسار دولي", nameEn: "Intl" });
    saveBasicDataSetupState("tenant_lookups", state);

    const reloaded = loadBasicDataSetupState("tenant_lookups");
    expect(reloaded.basicLookups.tracks[0].nameAr).toBe("مسار دولي");

    const lookupsPanelSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/BasicDataLookupsPanel.tsx"),
      "utf8",
    );
    expect(lookupsPanelSource).toContain('data-testid="basic-data-lookups-panel"');
    expect(lookupsPanelSource).toContain('data-testid="lookup-save-btn"');
    expect(centerSource).toContain("<BasicDataLookupsPanel");
  });

  it("defines all 7 core_data dictionaries (incl. Banks SABB/Payroll & ID Validation Rule engine)", () => {
    const coreDataItems = BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === "core_data");
    expect(coreDataItems.map((m) => m.titleAr)).toEqual([
      "التصنيف المسائلات",
      "الحاله الاجتماعيه",
      "الجنسيه",
      "الديانه",
      "الدولة",
      "بنك",
      "نوع الهوية",
    ]);

    const lookups = createDefaultBasicDataLookups();
    expect(lookups.inquiryCategories).toHaveLength(7);
    expect(lookups.banks.length).toBeGreaterThanOrEqual(10);
    expect(lookups.banks.some((b) => b.bankCode === "RJHI" && b.isPayrollDisbursementBank)).toBe(
      true,
    );

    const nationalId = lookups.idTypes.find((t) => t.idCode === "NATIONAL_ID")!;
    const iqama = lookups.idTypes.find((t) => t.idCode === "IQAMA")!;
    const passport = lookups.idTypes.find((t) => t.idCode === "PASSPORT")!;

    expect(formatIdValidationRuleAr(nationalId)).toBe("أرقام فقط، عدد الخانات 10، يبدأ بـ 1");
    expect(testIdNumberAgainstRule("1012345678", nationalId).valid).toBe(true);
    expect(testIdNumberAgainstRule("2012345678", nationalId).valid).toBe(false);
    expect(testIdNumberAgainstRule("2012345678", iqama).valid).toBe(true);
    expect(testIdNumberAgainstRule("A1234567", passport).valid).toBe(true);
    expect(testIdNumberAgainstRule("A12", passport).valid).toBe(false);
  });

  it("defines all 8 contracts_docs_quals dictionaries matching screenshots (incl. Ajeer, clauses, doc alerts & evaluation)", () => {
    const tab3Items = BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === "contracts_docs_quals");
    expect(tab3Items.map((m) => m.titleAr)).toEqual([
      "نوع العقد",
      "الجامعة",
      "المؤهلات الدراسيه",
      "بنود العقد",
      "المستندات",
      "التقيم",
      "التقدير",
      "نوع التدريب",
    ]);

    const lookups = createDefaultBasicDataLookups();
    expect(lookups.contractTypes.some((c) => c.isAjeer)).toBe(true);
    expect(lookups.universities.length).toBeGreaterThanOrEqual(5);
    expect(lookups.contractClauses[0].isActive).toBe(true);
    expect(lookups.documentTypes[0].alertDaysBefore).toBe(90);
    expect(lookups.documentTypes[0].docBandType).toBe("الهوية");
    expect(lookups.trainingTypes.length).toBeGreaterThanOrEqual(3);
  });

  it("defines all 3 insurance_company screens matching screenshots (company policy, class, age brackets)", () => {
    const tab4Items = BASIC_LOOKUP_MENU_ITEMS.filter((m) => m.topTab === "insurance_company");
    expect(tab4Items.map((m) => m.titleAr)).toEqual([
      "شركه التامين",
      "فئه التامين",
      "اسم الفئة العمرية",
    ]);

    const lookups = createDefaultBasicDataLookups();
    expect(lookups.insuranceCompanies[0].policyDocumentNumber).toBeTruthy();
    expect(lookups.insuranceCompanies[0].startDate).toBeTruthy();
    expect(lookups.insuranceClasses[0].insuranceCompanyName).toBe("بوبا العربية");
    expect(Array.isArray(lookups.insuranceAgeBrackets)).toBe(true);
  });

  it("implements all 9 Account Linking tabs with SOCPA presets, readiness scoring & tenant persistence", () => {
    expect(ACCOUNT_LINKING_TABS.map((t) => t.titleAr)).toEqual([
      "ربط لائحة",
      "ربط مراكز التكلفة",
      "ربط المصروفات الحكومية",
      "ربط الإجازات",
      "ربط الاستحقاقات",
      "ربط الاستقطاعات",
      "ربط الجزاءات",
      "ربط نهاية الخدمة",
      "ربط نوع العمليات للحسابات العامة",
    ]);

    const defaults = createDefaultAccountLinkingConfig();
    expect(defaults.chartOfAccounts.length).toBeGreaterThanOrEqual(20);
    expect(defaults.regulations.overtimeDebitAccount).toContain("5.1.1.1.7");
    expect(defaults.regulations.netSalaryCreditAccount).toContain("2.1.1.1.1");
    expect(defaults.journalOperations.payrollPosting).toBe("قيود يومية");
    expect(defaults.journalOperations.blockPostingIfUnmapped).toBe(true);

    const defaultReadiness = computeAccountLinkingReadiness(defaults);
    expect(defaultReadiness.completedTabs).toBe(2);
    expect(defaultReadiness.totalTabs).toBe(9);

    const socpa = createStandardSocpaAccountLinkingConfig("المقر الرئيسي");
    const socpaReadiness = computeAccountLinkingReadiness(socpa);
    expect(socpaReadiness.completedTabs).toBe(9);
    expect(socpaReadiness.percent).toBe(100);

    const state = createDefaultBasicDataSetupState("شركة ج");
    state.accountLinking = socpa;
    saveBasicDataSetupState("tenant_acct_link", state);

    const reloaded = loadBasicDataSetupState("tenant_acct_link");
    expect(reloaded.accountLinking.earnings.length).toBeGreaterThanOrEqual(3);
    expect(reloaded.accountLinking.eosb.length).toBe(1);
    expect(centerSource).toContain("<AccountLinkingPanel");
  });

  it("wires all Add Employee Wizard lookup fields to BasicDataSetup with real-time cross-tab sync", () => {
    const storeSource = readFileSync(
      resolve(process.cwd(), "src/lib/domains/setup/basic-data-setup-store.ts"),
      "utf8",
    );
    const employeesViewSource = readFileSync(
      resolve(process.cwd(), "src/components/employees/EmployeesView.tsx"),
      "utf8",
    );

    expect(storeSource).toContain('window.addEventListener("storage", onStorage)');
    expect(storeSource).toContain('window.addEventListener("focus", onFocusOrVisible)');

    for (const lookupProp of [
      "basicDataState.basicLookups.nationalities",
      "basicDataState.basicLookups.religions",
      "basicDataState.basicLookups.countries",
      "basicDataState.basicLookups.mainDepartments",
      "basicDataState.basicLookups.tracks",
      "basicDataState.basicLookups.departments",
      "basicDataState.basicLookups.sectors",
      "basicDataState.basicLookups.jobLevels",
      "basicDataState.basicLookups.currentJobs",
      "basicDataState.basicLookups.specialties",
      "basicDataState.basicLookups.jobTitles",
      "basicDataState.basicLookups.qualifications",
      "basicDataState.basicLookups.contractClauses",
      "basicDataState.basicLookups.jobCategories",
      "basicDataState.basicLookups.banks",
      "basicDataState.sponsors",
    ]) {
      expect(employeesViewSource).toContain(lookupProp);
    }
  });

  it("includes all 7 unified operational policy screens, presets, calculators, and tenant persistence", () => {
    expect(DEFAULT_EARNINGS_REGULATION_PRESETS.length).toBeGreaterThanOrEqual(7);
    expect(DEFAULT_DEDUCTIONS_REGULATION_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(DEFAULT_BANK_COMMISSION_PRESETS.length).toBeGreaterThanOrEqual(6);
    expect(DEFAULT_LOAN_POLICY_PRESETS.length).toBeGreaterThanOrEqual(4);

    // Housing 25% of 10,000 basic = 2,500
    expect(computeEarningPreviewAmount({ calcType: "percent_of_basic", defaultValue: 25 }, 10000)).toBe(2500);
    expect(computeEarningPreviewAmount({ calcType: "fixed", defaultValue: 750 }, 10000)).toBe(750);

    // Personal loan 3x basic (10,000) over 12 installments = 30,000 total / 2,500 monthly
    const loanPreview = computeLoanMaxPreviewAmount(
      { maxAmountType: "months_of_basic", maxAmountValue: 3, maxInstallments: 12 },
      10000,
    );
    expect(loanPreview.maxLoanAmount).toBe(30000);
    expect(loanPreview.monthlyInstallment).toBe(2500);

    const state = createDefaultBasicDataSetupState("شركة د");
    state.earningsRegulations.push({
      id: "ern_custom_test",
      code: "ERN-099",
      nameAr: "بدل نوبة ليلية",
      nameEn: "Night Shift Allowance",
      calcType: "fixed",
      defaultValue: 600,
      isTaxableGosi: false,
      includeInEosb: false,
      includeInLeavePay: false,
      includeInOvertimeBase: false,
      isRecurring: true,
      linkedGlAccountCode: "510203",
      isActive: true,
    });
    state.loanPolicies[0] = { ...state.loanPolicies[0], maxInstallments: 2 };
    saveBasicDataSetupState("tenant_ops_policies", state);

    const reloaded = loadBasicDataSetupState("tenant_ops_policies");
    expect(reloaded.earningsRegulations.some((e) => e.id === "ern_custom_test")).toBe(true);
    expect(reloaded.loanPolicies[0].maxInstallments).toBe(2);

    // Verify standalone RegulationsSetupCenter mounts all 7 regulation screens outside BasicDataSetupCenter
    const regulationsCenterSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/RegulationsSetupCenter.tsx"),
      "utf8",
    );
    const regulationsRouteSource = readFileSync(
      resolve(process.cwd(), "src/routes/_authenticated/regulations-setup.tsx"),
      "utf8",
    );
    expect(regulationsRouteSource).toContain('createFileRoute("/_authenticated/regulations-setup")');
    expect(regulationsRouteSource).toContain("<RegulationsSetupCenter");
    expect(sidebarSource).toContain("regulations_setup");
    expect(sidebarSource).toContain("تهيئة اللوائح");
    expect(centerSource).toContain("<OrganizationView />");
    expect(centerSource).not.toContain("<EarningsRegulationPanel");
    expect(regulationsCenterSource).toContain("<EarningsRegulationPanel");
    expect(regulationsCenterSource).toContain("<DeductionsRegulationPanel");
    expect(regulationsCenterSource).toContain("<BankCommissionsSetupPanel");
    expect(regulationsCenterSource).toContain("<LeavePoliciesSetupPanel />");
    expect(regulationsCenterSource).toContain("<WorkGroupsSetupPanel />");
    expect(setupDashboardSource).not.toContain("<ShiftDefinitionsSetupPanel");
    expect(setupDashboardSource).not.toContain("<AttendancePolicySetupPanel");
    expect(setupDashboardSource).not.toContain("<LeavePoliciesSetupPanel");
    expect(setupDashboardSource).not.toContain("<OnboardingProbationSetupPanel");
    expect(setupDashboardSource).not.toContain("<ExpensesPolicySetupPanel");
    expect(setupDashboardSource).not.toContain("<AssetsDocumentsSetupPanel");
    expect(setupDashboardSource).not.toContain("<WorkflowChainsSetupPanel");
    expect(setupDashboardSource).toContain('data-testid="leaves-moved-to-regulations-card"');
    expect(setupDashboardSource).toContain('data-testid="onboarding-moved-to-regulations-card"');
    expect(setupDashboardSource).toContain('data-testid="expenses-moved-to-regulations-card"');
    expect(setupDashboardSource).toContain('data-testid="assets-docs-moved-to-regulations-card"');
    expect(setupDashboardSource).toContain('data-testid="workflows-moved-to-regulations-card"');
    expect(setupDashboardSource).not.toContain('data-testid="time-hub-jump-work-schedules"');
    const leavePanelSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/LeavePoliciesSetupPanel.tsx"),
      "utf8",
    );
    expect(leavePanelSource).toContain('data-testid="leave-regulation-statutory-rules"');
    const onboardingViewSource = readFileSync(
      resolve(process.cwd(), "src/components/onboarding/OnboardingView.tsx"),
      "utf8",
    );
    expect(onboardingViewSource).toContain("onboarding_probation_setup");
    expect(onboardingViewSource).not.toContain("/setup?tab=onboarding_setup");
    expect(regulationsCenterSource).toContain("<LoanPoliciesSetupPanel");
    expect(regulationsCenterSource).toContain("<ExpensesPolicySetupPanel />");
    expect(regulationsCenterSource).toContain("<AssetsDocumentsSetupPanel />");
    expect(regulationsCenterSource).toContain("<OnboardingProbationSetupPanel />");
    expect(regulationsCenterSource).toContain("<WorkflowChainsSetupPanel />");
  });

  it("evaluates employee loan requests accurately against configured Loan Policies and wires PayrollView live", () => {
    const personalPolicy = DEFAULT_LOAN_POLICY_PRESETS.find((p) => p.id === "ln_personal")!;
    const refDate = new Date("2026-12-25T00:00:00");

    // 1. Valid request within all limits with valid guarantor
    const okEval = evaluateEmployeeLoanAgainstPolicy({
      policy: personalPolicy,
      employeeBasicSalary: 10000,
      employeeGrossSalary: 13500,
      hireDate: "2025-01-01",
      activeLoansCount: 0,
      requestedAmount: 24000,
      requestedInstallments: 12,
      employeeId: "emp_1",
      guarantorEmployeeId: "emp_2",
      referenceDate: refDate,
    });
    expect(okEval.isEligible).toBe(true);
    expect(okEval.blockers).toHaveLength(0);
    expect(okEval.maxAllowedAmount).toBe(30000);
    expect(okEval.monthlyInstallment).toBe(2000);
    expect(okEval.backendLoanType).toBe("personal_advance");
    expect(buildLoanInstallmentOptions(12)).toContain(12);
    expect(mapLoanCategoryToBackendType("housing_loan")).toBe("housing_advance");

    // 2. Violates service months, duplicate active loan, amount cap, deduction cap, and self-guarantor
    const blockedEval = evaluateEmployeeLoanAgainstPolicy({
      policy: personalPolicy,
      employeeBasicSalary: 10000,
      employeeGrossSalary: 10000,
      hireDate: "2026-10-01",
      activeLoansCount: 1,
      requestedAmount: 40000,
      requestedInstallments: 4,
      employeeId: "emp_1",
      guarantorEmployeeId: "emp_1",
      referenceDate: refDate,
    });
    expect(blockedEval.isEligible).toBe(false);
    expect(blockedEval.blockers.length).toBeGreaterThanOrEqual(5);

    // 3. Verify live wiring inside PayrollView (/loans)
    const payrollViewSource = readFileSync(
      resolve(process.cwd(), "src/components/payroll/PayrollView.tsx"),
      "utf8",
    );
    expect(payrollViewSource).toContain("evaluateEmployeeLoanAgainstPolicy");
    expect(payrollViewSource).toContain('data-testid="loan-policy-select"');
    expect(payrollViewSource).toContain('data-testid="loan-policy-summary-card"');
    expect(payrollViewSource).toContain('data-testid="loan-guarantor-select"');
    expect(payrollViewSource).toContain('data-testid="loan-policy-blockers"');
    expect(payrollViewSource).toContain('data-testid="loans-jump-to-policy-setup"');
    expect(payrollViewSource).toContain('data-testid="loans-organized-register"');
    expect(payrollViewSource).toContain('data-testid="loans-delete-demo-btn"');
    expect(payrollViewSource).toContain('data-testid="loans-bulk-delete-btn"');
  });

  it("supports custom loan types, 3-stage approval pipeline with assigned users, and annual branch loan budgets", () => {
    expect(DEFAULT_LOAN_TYPE_PRESETS.some((t) => t.nameAr.includes("سلفة شخصية"))).toBe(true);
    expect(DEFAULT_LOAN_TYPE_PRESETS.some((t) => t.nameAr.includes("الطلاب"))).toBe(true);

    expect(DEFAULT_LOAN_APPROVAL_STAGE_PRESETS.map((s) => s.stageType)).toEqual([
      "financial_approval",
      "installment_scheduling",
      "disbursement_gl_posting",
    ]);
    expect(DEFAULT_LOAN_APPROVAL_STAGE_PRESETS[2].autoPostToGl).toBe(true);

    const budgetSummary = computeBranchLoanBudgetSummary(
      [
        {
          id: "b1",
          fiscalYear: 2026,
          branchId: "loc_ruh",
          branchNameAr: "فرع الرياض",
          allocatedBudget: 100000,
          alertThresholdPercent: 80,
          enforceHardStop: true,
          status: "open",
        },
      ],
      [
        { employeeId: "e1", principalAmount: 60000, status: "active", startDate: "2026-03-01" },
        { employeeId: "e1", principalAmount: 25000, status: "approved", startDate: "2026-06-01" },
        { employeeId: "e1", principalAmount: 15000, status: "rejected", startDate: "2026-07-01" },
      ],
      [{ id: "e1", workLocationId: "loc_ruh", workLocationName: "فرع الرياض" }],
    );
    expect(budgetSummary[0].usedAmount).toBe(85000);
    expect(budgetSummary[0].remainingAmount).toBe(15000);
    expect(budgetSummary[0].utilizationPercent).toBe(85);
    expect(budgetSummary[0].isNearLimit).toBe(true);
    expect(budgetSummary[0].isOverBudget).toBe(false);

    // Tenant persistence for custom loan types, approval stages with assigned users, and branch budgets
    const state = createDefaultBasicDataSetupState("شركة هـ");
    state.loanTypes.push({
      id: "lt_car_custom",
      code: "LT-099",
      nameAr: "سلفة تمويل سيارة",
      nameEn: "Car Loan",
      baseCategory: "custom",
      linkedGlAccountCode: "110501",
      isActive: true,
    });
    state.loanApprovalStages[0].assignedUsers.push({
      userId: "emp_cfo",
      nameAr: "أحمد العتيبي",
      roleLabelAr: "المدير المالي",
    });
    saveBasicDataSetupState("tenant_loans_suite", state);

    const reloaded = loadBasicDataSetupState("tenant_loans_suite");
    expect(reloaded.loanTypes.some((t) => t.id === "lt_car_custom")).toBe(true);
    expect(reloaded.loanApprovalStages[0].assignedUsers.some((u) => u.userId === "emp_cfo")).toBe(true);

    const suiteSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/LoanSetupSuitePanel.tsx"),
      "utf8",
    );
    expect(suiteSource).toContain('data-testid="loan-policies-compact-grid"');
    expect(suiteSource).toContain('data-testid="loan-types-setup-section"');
    expect(suiteSource).toContain('data-testid="loan-approval-stages-section"');
    expect(suiteSource).toContain('data-testid="branch-loan-budgets-section"');
  });

  it("resolves official Saudi GOSI gradual progression (9.75% -> 11.75% employee, 11.75% -> 13.75% employer) accurately across 2024-2028+", () => {
    const gosi = createDefaultGosiGradualScheduleConfig();
    expect(DEFAULT_GOSI_GRADUAL_STEPS).toHaveLength(5);
    expect(gosi.newEntrantCutoffDate).toBe("2024-07-03");
    expect(gosi.maxContributoryWage).toBe(45000);

    // Verify all 5 official gradual rates for a new Saudi entrant (registered on 2024-08-01)
    const expectedByDate: Array<[string, number, number]> = [
      ["2024-08-15", 9.75, 11.75],
      ["2025-07-01", 10.25, 12.25],
      ["2026-07-01", 10.75, 12.75],
      ["2027-07-01", 11.25, 13.25],
      ["2028-07-01", 11.75, 13.75],
    ];

    for (const [payrollDate, expEmpPct, expErPct] of expectedByDate) {
      const res = resolveEmployeeGosiContribution({
        config: gosi,
        isSaudi: true,
        firstRegistrationDate: "2024-08-01",
        payrollDate,
        basicSalary: 8000,
        housingAllowance: 2000,
      });
      expect(res.cohort).toBe("saudi_new_entrant");
      expect(res.contributoryWage).toBe(10000);
      expect(res.employeePct).toBe(expEmpPct);
      expect(res.employerPct).toBe(expErPct);
      expect(res.employeeAmount).toBe(expEmpPct * 100);
      expect(res.employerAmount).toBe(expErPct * 100);
    }

    // Next scheduled transition check from 2025 -> 2026 (10.25% -> 10.75%)
    const res2025 = resolveEmployeeGosiContribution({
      config: gosi,
      isSaudi: true,
      firstRegistrationDate: "2024-09-01",
      payrollDate: "2025-11-01",
      basicSalary: 10000,
    });
    expect(res2025.nextScheduledStep?.effectiveFrom).toBe("2026-07-01");
    expect(getGosiStepTotals(res2025.nextScheduledStep!).employeePct).toBe(10.75);

    // Legacy Saudi contributor (registered before 2024-07-03) stays fixed at 9.75% / 11.75% even in 2028
    const legacy = resolveEmployeeGosiContribution({
      config: gosi,
      isSaudi: true,
      firstRegistrationDate: "2022-01-15",
      payrollDate: "2028-09-01",
      basicSalary: 50000,
      housingAllowance: 10000,
    });
    expect(legacy.cohort).toBe("saudi_legacy");
    expect(legacy.contributoryWage).toBe(45000); // Capped at 45,000 SAR
    expect(legacy.employeePct).toBe(9.75);
    expect(legacy.employerPct).toBe(11.75);

    // Non-Saudi employee pays 0%, employer pays 2% occupational hazards
    const expat = resolveEmployeeGosiContribution({
      config: gosi,
      isSaudi: false,
      firstRegistrationDate: "2025-01-01",
      payrollDate: "2026-09-01",
      basicSalary: 6000,
      housingAllowance: 1500,
    });
    expect(expat.cohort).toBe("non_saudi");
    expect(expat.employeePct).toBe(0);
    expect(expat.employerPct).toBe(2);
    expect(expat.employerAmount).toBe(150);

    // Verify UI wiring inside DeductionsRegulationPanel
    const opsSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/OperationalPoliciesSetupPanels.tsx"),
      "utf8",
    );
    const gosiPanelSource = readFileSync(
      resolve(process.cwd(), "src/components/setup/GosiGradualSchedulePanel.tsx"),
      "utf8",
    );
    expect(opsSource).toContain("<GosiGradualSchedulePanel");
    expect(opsSource).toContain('data-testid="deductions-tab-gosi-schedule"');
    expect(gosiPanelSource).toContain('data-testid="gosi-gradual-schedule-panel"');
    expect(gosiPanelSource).toContain('data-testid="gosi-gradual-simulator"');
  });
});
