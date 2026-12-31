import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  resolveEmployeeWorkSchedule,
  formatTimeArabic,
  computeShiftDurationHours,
} from "../lib/domains/shifts/employee-schedule-resolver";
import {
  extractEmployeeMetadataPatch,
  mergeEmployeeWithExtendedFields,
} from "../lib/domains/employees/extended-employee-store";
import type { Employee, ShiftDefinition, WorkLocation } from "../types";

const SAMPLE_SHIFTS: ShiftDefinition[] = [
  {
    id: "shift-edu",
    companyId: "comp-1",
    code: "AND-SH-EDU",
    nameAr: "الدوام المدرسي الصباحي (الكادر التعليمي)",
    nameEn: "Morning School Shift",
    color: "#0284c7",
    type: "fixed",
    startTime: "07:00:00",
    endTime: "14:30:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 10,
    breakMinutes: 30,
    overtimeEligible: true,
    allowSinglePunch: false,
    isOvernight: false,
    workDays: [0, 1, 2, 3, 4],
    restDays: [5, 6],
    status: "active",
  },
  {
    id: "shift-adm",
    companyId: "comp-1",
    code: "AND-SH-ADM",
    nameAr: "الدوام الإداري الرسمي (الإدارة العامة)",
    nameEn: "Administrative Office Shift",
    color: "#10b981",
    type: "fixed",
    startTime: "08:00:00",
    endTime: "16:00:00",
    graceMinutesArrival: 15,
    graceMinutesDeparture: 15,
    breakMinutes: 45,
    overtimeEligible: true,
    allowSinglePunch: false,
    isOvernight: false,
    workDays: [0, 1, 2, 3, 4],
    restDays: [5, 6],
    status: "active",
  },
];

const SAMPLE_LOCATIONS: WorkLocation[] = [
  {
    id: "loc-hq",
    companyId: "comp-1",
    subsidiaryId: null,
    nameAr: "الإدارة العامة — جدة",
    nameEn: "HQ Jeddah",
    code: "AND-BR-01",
    address: "جدة — حي الزهراء",
    country: "SA",
    locationType: "headquarters",
    timezone: "Asia/Riyadh",
    radiusMeters: 200,
    defaultShiftId: "shift-adm",
    status: "active",
  },
  {
    id: "loc-school",
    companyId: "comp-1",
    subsidiaryId: null,
    nameAr: "فرع الزهراء (بنين)",
    nameEn: "Al-Zahra Boys",
    code: "AND-BR-02",
    address: "جدة — حي الزهراء",
    country: "SA",
    locationType: "branch",
    timezone: "Asia/Riyadh",
    radiusMeters: 200,
    defaultShiftId: "shift-edu",
    status: "active",
  },
];

describe("Employee Work Schedule Resolver", () => {
  it("formats 24h times into Arabic AM/PM labels and computes net hours accurately", () => {
    expect(formatTimeArabic("07:00:00")).toBe("07:00 ص");
    expect(formatTimeArabic("14:30:00")).toBe("02:30 م");
    expect(formatTimeArabic("00:15")).toBe("12:15 ص");
    expect(formatTimeArabic("12:00")).toBe("12:00 م");
    expect(computeShiftDurationHours("07:00:00", "14:30:00", 30)).toBe(7);
    expect(computeShiftDurationHours("08:00:00", "16:00:00", 45)).toBe(7.3);
  });

  it("resolves branch default shift when employee has no explicit override", () => {
    const schedule = resolveEmployeeWorkSchedule({
      employee: { id: "emp-1", workLocationId: "loc-school" },
      shifts: SAMPLE_SHIFTS,
      workLocations: SAMPLE_LOCATIONS,
      todayDate: new Date("2026-12-30T09:00:00Z"), // Wednesday (day 3)
    });

    expect(schedule.shiftCode).toBe("AND-SH-EDU");
    expect(schedule.source).toBe("branch_default");
    expect(schedule.startTimeFormatted).toBe("07:00 ص");
    expect(schedule.endTimeFormatted).toBe("02:30 م");
    expect(schedule.isTodayRestDay).toBe(false);
    expect(schedule.workDaysSummaryAr).toBe("الأحد إلى الخميس");
  });

  it("prefers explicit employee shiftId over branch default shift", () => {
    const schedule = resolveEmployeeWorkSchedule({
      employee: { id: "emp-2", workLocationId: "loc-school", shiftId: "shift-adm" },
      shifts: SAMPLE_SHIFTS,
      workLocations: SAMPLE_LOCATIONS,
      todayDate: new Date("2026-12-25T09:00:00Z"), // Friday (day 5 = rest day)
    });

    expect(schedule.shiftCode).toBe("AND-SH-ADM");
    expect(schedule.source).toBe("employee_assigned");
    expect(schedule.startTimeFormatted).toBe("08:00 ص");
    expect(schedule.endTimeFormatted).toBe("04:00 م");
    expect(schedule.isTodayRestDay).toBe(true);
  });

  it("resolves schedule from ESS empProfile.metadata.shiftId and work_location_id", () => {
    const schedule = resolveEmployeeWorkSchedule({
      empProfile: {
        id: "emp-ess-1",
        work_location_id: "loc-hq",
        metadata: { shiftId: "shift-edu" },
      },
      shifts: SAMPLE_SHIFTS,
      workLocations: SAMPLE_LOCATIONS,
    });

    expect(schedule.shiftCode).toBe("AND-SH-EDU");
    expect(schedule.source).toBe("employee_assigned");
    expect(schedule.locationName).toBe("الإدارة العامة — جدة");
  });
});

describe("Employee Extended Metadata Persistence & Hydration", () => {
  it("extracts address, contract history, qualifications, certifications, documents, and shift into DB metadata patch", () => {
    const patch = extractEmployeeMetadataPatch({
      shortNationalAddress: "JEDB4422",
      currentResidenceAddress: "حي الزهراء — جدة",
      nationalAddress: {
        buildingNo: "4422",
        street: "شارع الأمير سلطان",
        district: "الزهراء",
        city: "جدة",
        postalCode: "23522",
        additionalNo: "7182",
      },
      homeCountryAddress: {
        country: "السعودية",
        city: "الطائف",
        detailedAddress: "حي شهار",
        phone: "0550001122",
      },
      emergencyContact: {
        name: "سعد الغامدي",
        relation: "أخ",
        phone: "0551112233",
      },
      contractHistory: [
        {
          id: "ctr-1",
          qiwaContractNo: "QIWA-2025-100",
          startDate: "2025-01-01",
          endDate: "2025-12-31",
          status: "renewed",
        },
      ],
      educationRecords: [
        {
          id: "edu-1",
          degree: "بكالوريوس",
          major: "رياضيات",
          institution: "جامعة الملك عبدالعزيز",
          graduationYear: 2021,
        },
      ],
      certificationRecords: [
        {
          id: "cert-1",
          title: "الرخصة المهنية للوظائف التعليمية",
          issuer: "هيئة تقويم التعليم",
        },
      ],
      documentsList: [
        {
          id: "doc-1",
          type: "qualification",
          title: "شهادة البكالوريوس",
          docNo: "2021",
          expiryDate: "دائم",
          status: "valid",
        },
      ],
      shiftId: "shift-edu",
      shiftNameAr: "الدوام المدرسي الصباحي",
    });

    expect(patch.shortNationalAddress).toBe("JEDB4422");
    expect((patch.nationalAddress as Record<string, unknown>).city).toBe("جدة");
    expect((patch.homeCountryAddress as Record<string, unknown>).city).toBe("الطائف");
    expect((patch.emergencyContact as Record<string, unknown>).name).toBe("سعد الغامدي");
    expect(Array.isArray(patch.contractHistory)).toBe(true);
    expect(Array.isArray(patch.educationRecords)).toBe(true);
    expect(Array.isArray(patch.certificationRecords)).toBe(true);
    expect(Array.isArray(patch.documentsList)).toBe(true);
    expect(patch.shiftId).toBe("shift-edu");
  });

  it("hydrates structured records cleanly from Postgres customFields metadata", () => {
    const baseEmp = {
      id: "emp-meta-test",
      employeeNo: "AND-9999",
      firstNameAr: "محمد",
      lastNameAr: "الغامدي",
      email: "m@andalus.edu.sa",
      phone: "0550000000",
      nationalIdOrIqama: "1099999999",
      nationality: "سعودي",
      gender: "male",
      birthDate: "1994-01-01",
      maritalStatus: "married",
      subsidiaryId: "sub-1",
      departmentId: "dept-1",
      jobTitleAr: "معلم",
      workLocationId: "loc-school",
      hireDate: "2024-01-01",
      contractType: "full_time",
      status: "active",
      completionScore: 90,
      basicSalary: 8000,
      totalSalary: 10500,
      customFields: {
        shortNationalAddress: "JEDB9011",
        nationalAddress: {
          buildingNo: "9011",
          street: "الأمير فيصل",
          district: "الشاطئ",
          city: "جدة",
          postalCode: "23413",
          additionalNo: "3210",
        },
        educationRecords: [
          {
            id: "edu-db-1",
            degree: "ماجستير",
            major: "مناهج وطرق تدريس",
            institution: "جامعة أم القرى",
            graduationYear: 2023,
          },
        ],
        shiftId: "shift-edu",
      },
    } as unknown as Employee;

    const hydrated = mergeEmployeeWithExtendedFields(baseEmp);
    expect(hydrated.shortNationalAddress).toBe("JEDB9011");
    expect(hydrated.nationalAddress?.district).toBe("الشاطئ");
    expect(hydrated.educationRecords?.[0]?.degree).toBe("ماجستير");
    expect(hydrated.shiftId).toBe("shift-edu");
  });
});

describe("Employee 360° & ESS UI Contracts", () => {
  it("exposes editable national/home/emergency cards, contract editing/renewal, education/docs upload, and work schedule in EmployeeFullProfileView", () => {
    const filePath = path.resolve(
      process.cwd(),
      "src/components/employees/EmployeeFullProfileView.tsx",
    );
    const src = fs.readFileSync(filePath, "utf8");
    expect(src).toContain('data-testid="edit-national-address-btn"');
    expect(src).toContain('data-testid="edit-home-address-btn"');
    expect(src).toContain('data-testid="edit-emergency-contact-btn"');
    expect(src).toContain('data-testid="edit-contract-card-btn"');
    expect(src).toContain('data-testid="add-new-contract-btn"');
    expect(src).toContain('data-testid="add-education-btn"');
    expect(src).toContain('data-testid="add-certification-btn"');
    expect(src).toContain('data-testid="add-vault-document-btn"');
    expect(src).toContain('testId="profile-work-schedule-card"');
  });

  it("exposes work schedule card, editable address card, and self-service qualifications/documents upload in EssMobileView", () => {
    const filePath = path.resolve(process.cwd(), "src/components/ess/EssMobileView.tsx");
    const src = fs.readFileSync(filePath, "utf8");
    expect(src).toContain('testId="ess-overview-work-schedule-card"');
    expect(src).toContain('testId="ess-profile-work-schedule-card"');
    expect(src).toContain('data-testid="ess-profile-address-card"');
    expect(src).toContain('data-testid="ess-add-education-btn"');
    expect(src).toContain('data-testid="ess-add-document-btn"');
  });
});
