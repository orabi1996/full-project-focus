import { describe, expect, it } from "vitest";
import {
  compareIdentityWithExtracted,
  extractExpiryDateFromText,
  extractIdentityCandidatesFromText,
  normalizeDigits,
} from "../lib/ai/identity-doc-verifier";

describe("Identity & Iqama Document Verification Engine", () => {
  it("normalizes Arabic-Indic and Persian digits cleanly", () => {
    expect(normalizeDigits("٢٤١٥٦٧٨٩٠١")).toBe("2415678901");
    expect(normalizeDigits("۱۰۱۲۳۴۵۶۷۸")).toBe("1012345678");
  });

  it("extracts Iqama numbers including spaced OCR output and Arabic-Indic digits", () => {
    const res1 = extractIdentityCandidatesFromText("Resident Identity رقم الإقامة: ٢٤١٥ ٦٧٨٩ ٠١", "iqama");
    expect(res1.candidates).toContain("2415678901");
    expect(res1.detectedOtherType).toBeNull();

    const res2 = extractIdentityCandidatesFromText("ID No: 2498-1122-33 Expiry 15/08/2028", "iqama");
    expect(res2.candidates).toContain("2498112233");
    expect(res2.extractedExpiryDate).toBe("2028-08-15");
  });

  it("reports matched when entered Iqama matches the uploaded document", () => {
    const res = compareIdentityWithExtracted({
      enteredNumber: "2415678901",
      identityType: "iqama",
      candidates: ["2415678901"],
    });
    expect(res.status).toBe("matched");
    expect(res.extractedNumber).toBe("2415678901");
    expect(res.messageAr).toContain("تطابق مؤكد");
  });

  it("reports mismatch and exposes document number when entered Iqama differs", () => {
    const res = compareIdentityWithExtracted({
      enteredNumber: "2415678999",
      identityType: "iqama",
      candidates: ["2415678901"],
    });
    expect(res.status).toBe("mismatch");
    expect(res.extractedNumber).toBe("2415678901");
    expect(res.messageAr).toContain("عدم تطابق");
  });

  it("returns extracted_only when user uploads Iqama file before typing the number", () => {
    const res = compareIdentityWithExtracted({
      enteredNumber: "",
      identityType: "iqama",
      candidates: ["2415678901"],
    });
    expect(res.status).toBe("extracted_only");
    expect(res.extractedNumber).toBe("2415678901");
  });

  it("detects wrong identity type when National ID card is uploaded under Iqama", () => {
    const parsed = extractIdentityCandidatesFromText("الهوية الوطنية 1045678912", "iqama");
    expect(parsed.candidates).toEqual([]);
    expect(parsed.detectedOtherType).toBe("national_id");

    const comparison = compareIdentityWithExtracted({
      enteredNumber: "2415678901",
      identityType: "iqama",
      candidates: parsed.candidates,
      detectedOtherType: parsed.detectedOtherType,
    });
    expect(comparison.status).toBe("mismatch");
    expect(comparison.detectedOtherType).toBe("national_id");
  });

  it("honestly returns unreadable when no valid ID number is present and extracts ISO expiry dates", () => {
    const res = compareIdentityWithExtracted({
      enteredNumber: "2415678901",
      identityType: "iqama",
      candidates: [],
    });
    expect(res.status).toBe("unreadable");
    expect(extractExpiryDateFromText("تاريخ الانتهاء 2029-11-30")).toBe("2029-11-30");
  });
});
