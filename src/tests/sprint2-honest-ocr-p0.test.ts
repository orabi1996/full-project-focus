import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRecognize = vi.fn();
const mockTerminate = vi.fn();
const mockCreateWorker = vi.fn();

vi.mock("tesseract.js", () => ({
  createWorker: (...args: unknown[]) => mockCreateWorker(...args),
}));

import {
  EMPLOYEE_FIELD_LABELS_AR,
  REQUIRED_EMPLOYEE_EXTRACTION_FIELDS,
  getMissingRequiredEmployeeFields,
  parseEmployeeDetailsFromText,
  performEmployeeOCR,
} from "../lib/ai/ocr-employee-extractor";

function readSource(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), "utf8");
}

describe("Sprint 2 P0-2: Honest OCR & AI Employee Extraction Safeguards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTerminate.mockResolvedValue(undefined);
    mockCreateWorker.mockResolvedValue({
      recognize: mockRecognize,
      terminate: mockTerminate,
    });
  });

  describe("1. Zero Fabrication on Empty, Minimal, or Unrelated Input", () => {
    it.each([
      ["empty string", ""],
      ["whitespace only", "   \n\t  "],
      ["unrelated conversational text", "مرحباً، كيف حال النظام اليوم؟"],
    ])("never fabricates employee data for %s", (_label, input) => {
      const draft = parseEmployeeDetailsFromText(input);

      expect(draft.firstNameAr).toBe("");
      expect(draft.lastNameAr).toBe("");
      expect(draft.firstNameEn).toBe("");
      expect(draft.lastNameEn).toBe("");
      expect(draft.nationalIdOrIqama).toBe("");
      expect(draft.jobTitleAr).toBe("");
      expect(draft.jobTitleEn).toBe("");
      expect(draft.departmentId).toBe("");
      expect(draft.departmentName).toBe("");
      expect(draft.basicSalary).toBe(0);
      expect(draft.housingAllowance).toBe(0);
      expect(draft.transportAllowance).toBe(0);
      expect(draft.otherAllowances).toBe(0);
      expect(draft.totalSalary).toBe(0);
      expect(draft.nationality).toBe("");
      expect(draft.phone).toBe("");
      expect(draft.email).toBe("");
      expect(draft.birthDate).toBe("");
      expect(draft.hireDate).toBe("");
      expect(draft.employeeNo).toBe("");
      expect(draft.gender).toBeNull();
      expect(draft.maritalStatus).toBeNull();

      expect(draft.confidenceScore).toBe(0);
      expect(draft.extractedFields).toEqual([]);
      expect(Object.values(draft.fieldConfidence).every((v) => v === 0)).toBe(true);
      expect(draft.missingRequiredFields).toEqual([...REQUIRED_EMPLOYEE_EXTRACTION_FIELDS]);
      expect(draft.requiresHumanReview).toBe(true);
    });
  });

  describe("2. Partial & Complete Input Extraction Honesty", () => {
    it("extracts only supplied fields on partial input (name + salary) and reports missing fields honestly", () => {
      const draft = parseEmployeeDetailsFromText(
        "أضف موظف اسمه سارة العتيبي براتب 9500 ريال"
      );

      expect(draft.firstNameAr).toBe("سارة");
      expect(draft.lastNameAr).toContain("العتيبي");
      expect(draft.basicSalary).toBe(9500);
      expect(draft.totalSalary).toBe(9500);

      // Unsupplied fields MUST remain empty / zero / null
      expect(draft.nationalIdOrIqama).toBe("");
      expect(draft.jobTitleAr).toBe("");
      expect(draft.phone).toBe("");
      expect(draft.email).toBe("");
      expect(draft.birthDate).toBe("");
      expect(draft.hireDate).toBe("");
      expect(draft.nationality).toBe("");
      expect(draft.departmentName).toBe("");
      expect(draft.housingAllowance).toBe(0);
      expect(draft.transportAllowance).toBe(0);
      expect(draft.gender).toBeNull();
      expect(draft.maritalStatus).toBeNull();

      expect(draft.confidenceScore).toBeGreaterThan(0);
      expect(draft.confidenceScore).toBeLessThan(1);
      expect(draft.extractedFields).toEqual(
        expect.arrayContaining(["firstNameAr", "lastNameAr", "basicSalary"])
      );
      expect(draft.extractedFields).not.toContain("nationalIdOrIqama");
      expect(draft.extractedFields).not.toContain("phone");
      expect(draft.extractedFields).not.toContain("email");
      expect(draft.fieldConfidence.firstNameAr).toBeGreaterThan(0);
      expect(draft.fieldConfidence.basicSalary).toBeGreaterThan(0);
      expect(draft.fieldConfidence.nationalIdOrIqama).toBe(0);
      expect(draft.fieldConfidence.phone).toBe(0);
      expect(draft.fieldConfidence.email).toBe(0);

      expect(draft.missingRequiredFields).toEqual([
        "nationalIdOrIqama",
        "jobTitleAr",
        "phone",
        "email",
      ]);
      expect(draft.requiresHumanReview).toBe(true);
    });

    it("extracts name, job title, salary, and ID while flagging missing phone and email", () => {
      const draft = parseEmployeeDetailsFromText(
        "أضف موظف اسمه عادل الشمري محاسب عام براتب 8500 ريال هوية 1022334455"
      );

      expect(draft.firstNameAr).toBe("عادل");
      expect(draft.lastNameAr).toContain("الشمري");
      expect(draft.jobTitleAr).toBe("محاسب مالي");
      expect(draft.basicSalary).toBe(8500);
      expect(draft.nationalIdOrIqama).toBe("1022334455");
      expect(draft.phone).toBe("");
      expect(draft.email).toBe("");
      expect(draft.missingRequiredFields).toEqual(["phone", "email"]);
      expect(getMissingRequiredEmployeeFields(draft)).toEqual(["phone", "email"]);
      expect(draft.requiresHumanReview).toBe(true);
    });

    it("reports zero missingRequiredFields only when every required field is present, while still requiring human review", () => {
      const fullPrompt = [
        "الاسم: نورة الحربي",
        "Name: Noura Alharbi",
        "المسمى الوظيفي: مهندس برمجيات",
        "القسم: تقنية المعلومات",
        "الهوية: 1044556677",
        "الراتب الأساسي: 15000",
        "بدل السكن: 3750",
        "بدل النقل: 1000",
        "الجوال: 0554433221",
        "البريد: noura.harbi@company.sa",
        "الجنسية: سعودية",
        "الجنس: أنثى",
        "الحالة: متزوجة",
        "تاريخ الميلاد: 1994-05-12",
        "تاريخ المباشرة: 2026-02-01",
        "الرقم الوظيفي: EMP-9042",
      ].join("\n");

      const draft = parseEmployeeDetailsFromText(fullPrompt);

      expect(draft.firstNameAr).toBe("نورة");
      expect(draft.lastNameAr).toBe("الحربي");
      expect(draft.firstNameEn).toBe("Noura");
      expect(draft.lastNameEn).toBe("Alharbi");
      expect(draft.nationalIdOrIqama).toBe("1044556677");
      expect(draft.jobTitleAr).toBe("مهندس برمجيات");
      expect(draft.basicSalary).toBe(15000);
      expect(draft.housingAllowance).toBe(3750);
      expect(draft.transportAllowance).toBe(1000);
      expect(draft.totalSalary).toBe(19750);
      expect(draft.phone).toBe("0554433221");
      expect(draft.email).toBe("noura.harbi@company.sa");
      expect(draft.nationality).toBe("سعودي");
      expect(draft.gender).toBe("female");
      expect(draft.maritalStatus).toBe("married");
      expect(draft.birthDate).toBe("1994-05-12");
      expect(draft.hireDate).toBe("2026-02-01");
      expect(draft.employeeNo).toBe("EMP-9042");
      expect(draft.missingRequiredFields).toEqual([]);
      expect(draft.confidenceScore).toBeGreaterThan(0.8);
      expect(draft.requiresHumanReview).toBe(true);
    });

    it("provides Arabic labels for every required extraction field", () => {
      for (const field of REQUIRED_EMPLOYEE_EXTRACTION_FIELDS) {
        expect(EMPLOYEE_FIELD_LABELS_AR[field]).toBeTruthy();
      }
    });
  });

  describe("3. performEmployeeOCR Honest Failure Contracts", () => {
    it("returns success:false and extractedDraft:null on empty or missing image source without initializing Tesseract", async () => {
      const emptyRes = await performEmployeeOCR("");
      expect(emptyRes.success).toBe(false);
      expect(emptyRes.extractedDraft).toBeNull();
      expect(emptyRes.confidence).toBe(0);
      expect(emptyRes.error).toBeTruthy();

      const whitespaceRes = await performEmployeeOCR("   ");
      expect(whitespaceRes.success).toBe(false);
      expect(whitespaceRes.extractedDraft).toBeNull();
      expect(whitespaceRes.error).toBeTruthy();

      const nullRes = await performEmployeeOCR(null as unknown as string);
      expect(nullRes.success).toBe(false);
      expect(nullRes.extractedDraft).toBeNull();
      expect(nullRes.error).toBeTruthy();

      expect(mockCreateWorker).not.toHaveBeenCalled();
    });

    it("returns success:false and extractedDraft:null when OCR yields unreadable or too-short text", async () => {
      mockRecognize.mockResolvedValue({
        data: { text: "  ", confidence: 12 },
      });

      const res = await performEmployeeOCR("data:image/png;base64,AAA");
      expect(res.success).toBe(false);
      expect(res.extractedDraft).toBeNull();
      expect(res.error).toContain("OCR");
      expect(mockTerminate).toHaveBeenCalledTimes(1);
    });

    it("returns success:false and extractedDraft:null when OCR text contains no valid employee fields", async () => {
      mockRecognize.mockResolvedValue({
        data: { text: "إيصال استلام بضاعة مستودع رقم ٤", confidence: 78 },
      });

      const res = await performEmployeeOCR("data:image/png;base64,BBB");
      expect(res.success).toBe(false);
      expect(res.extractedDraft).toBeNull();
      expect(res.error).toBeTruthy();
      expect(mockTerminate).toHaveBeenCalledTimes(1);
    });

    it("returns success:false and extractedDraft:null when Tesseract throws, never fabricating a fallback draft", async () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      mockCreateWorker.mockRejectedValue(new Error("WASM load failed"));

      const res = await performEmployeeOCR("data:image/png;base64,CCC");
      expect(res.success).toBe(false);
      expect(res.extractedDraft).toBeNull();
      expect(res.rawText).toBe("");
      expect(res.confidence).toBe(0);
      expect(res.error).toContain("WASM load failed");

      warnSpy.mockRestore();
    });

    it("returns success:true with an honest partial draft when OCR reads valid employee fields", async () => {
      mockRecognize.mockResolvedValue({
        data: {
          text: "الاسم: خالد الدوسري\nالهوية: 1055667788\nالراتب الأساسي: 11000",
          confidence: 89,
        },
      });

      const res = await performEmployeeOCR("data:image/png;base64,DDD");
      expect(res.success).toBe(true);
      expect(res.extractedDraft).not.toBeNull();
      expect(res.extractedDraft?.firstNameAr).toBe("خالد");
      expect(res.extractedDraft?.lastNameAr).toBe("الدوسري");
      expect(res.extractedDraft?.nationalIdOrIqama).toBe("1055667788");
      expect(res.extractedDraft?.basicSalary).toBe(11000);
      expect(res.extractedDraft?.phone).toBe("");
      expect(res.extractedDraft?.email).toBe("");
      expect(res.extractedDraft?.missingRequiredFields).toEqual([
        "jobTitleAr",
        "phone",
        "email",
      ]);
      expect(res.extractedDraft?.requiresHumanReview).toBe(true);
      expect(mockTerminate).toHaveBeenCalledTimes(1);
    });
  });

  describe("4. AICopilotView & Extractor Source Contracts (Zero Fabricated Bank/IBAN & Mandatory HR Review UI)", () => {
    it("includes mandatory honest OCR & HR review testids and disables confirmation until review is complete", () => {
      const view = readSource("src/components/ai/AICopilotView.tsx");

      expect(view).toContain('data-testid="ai-ocr-error-banner"');
      expect(view).toContain('data-testid="ai-missing-fields-alert"');
      expect(view).toContain('data-testid="ai-hr-review-checkbox"');
      expect(view).toContain('data-testid="ai-confirm-employee-btn"');
      expect(view).toContain("missingRequired.length === 0 && isHrReviewed");
      expect(view).toContain("getMissingRequiredEmployeeFields(draft)");
    });

    it("does NOT fabricate مصرف الراجحي or random IBANs on employee creation in AICopilotView", () => {
      const view = readSource("src/components/ai/AICopilotView.tsx");

      expect(view).not.toContain("مصرف الراجحي");
      expect(view).not.toMatch(/iban:\s*`SA\$\{Math\.floor/);
      expect(view).toContain('bankName: ""');
      expect(view).toContain('iban: ""');
    });

    it("does NOT contain fabricated default ID, phone, email, birthdate, or salary fallbacks in ocr-employee-extractor.ts", () => {
      const extractor = readSource("src/lib/ai/ocr-employee-extractor.ts");

      expect(extractor).not.toContain("0501234567");
      expect(extractor).not.toContain("1990-01-01");
      expect(extractor).not.toContain("@madarx.sa");
      expect(extractor).not.toMatch(/basicSalary\s*=\s*7500/);
      expect(extractor).not.toMatch(/nationalIdOrIqama\s*=\s*`10\$\{Math\.floor/);
    });
  });
});
