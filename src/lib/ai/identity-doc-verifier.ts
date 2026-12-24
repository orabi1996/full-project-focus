/**
 * Focus HRMS: Identity & Iqama Document Verification Engine
 *
 * Extracts National ID (1XXXXXXXXX), Iqama (2XXXXXXXXX), Border Number (3/4XXXXXXXXX),
 * or Passport numbers from uploaded identity documents (images via Tesseract.js OCR,
 * or PDF/text/filename streams) and compares them in real time against the entered ID.
 *
 * Zero fabrication: if no valid number can be read from the document, returns status "unreadable"
 * so HR can verify visually.
 */

import { createWorker } from "tesseract.js";

export type VerifiableIdentityType = "national_id" | "iqama" | "passport" | "border_number";

export type IdentityVerificationStatus =
  | "idle"
  | "scanning"
  | "matched"
  | "mismatch"
  | "extracted_only"
  | "unreadable";

export interface IdentityVerificationResult {
  status: IdentityVerificationStatus;
  extractedNumber: string | null;
  allCandidates: string[];
  extractedExpiryDate: string | null;
  detectedOtherType?: VerifiableIdentityType | null;
  confidence?: number;
  messageAr: string;
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

/** Converts Arabic-Indic and Persian digits to ASCII digits (0-9). */
export function normalizeDigits(input: string): string {
  return (input || "").replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

/** Normalizes an entered or extracted identity number for strict comparison. */
export function normalizeIdentityValue(value: string, type: VerifiableIdentityType): string {
  const ascii = normalizeDigits(value).trim().toUpperCase();
  if (type === "passport") {
    return ascii.replace(/[^A-Z0-9]/g, "");
  }
  return ascii.replace(/\D/g, "");
}

/** Extracts Gregorian expiry date candidates (YYYY-MM-DD) from text if present. */
export function extractExpiryDateFromText(rawText: string): string | null {
  const text = normalizeDigits(rawText);
  const candidates: string[] = [];

  for (const m of text.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (year >= 2024 && year <= 2045 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      candidates.push(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
  }

  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/g)) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (year >= 2024 && year <= 2045 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      candidates.push(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
  }

  if (candidates.length === 0) return null;
  // Expiry date is typically the latest future date printed on the card
  return Array.from(new Set(candidates)).sort().at(-1) ?? null;
}

/**
 * Extracts candidate identity numbers matching the chosen identity type (plus detects if another
 * Saudi ID type was found instead, e.g., National ID uploaded when Iqama was selected).
 */
export function extractIdentityCandidatesFromText(
  rawText: string,
  identityType: VerifiableIdentityType,
): {
  candidates: string[];
  detectedOtherType: VerifiableIdentityType | null;
  extractedExpiryDate: string | null;
} {
  const normalized = normalizeDigits(rawText || "");
  // Collapse single spaces/hyphens inside digit sequences (common in OCR output like "2415 6789 01")
  const compactDigitsText = normalized.replace(/(\d)[\s-]+(?=\d)/g, "$1");

  const tenDigitMatches = Array.from(
    new Set(
      [...normalized.matchAll(/(?<!\d)(\d{10})(?!\d)/g), ...compactDigitsText.matchAll(/(?<!\d)(\d{10})(?!\d)/g)].map(
        (m) => m[1],
      ),
    ),
  );

  const nationalIds = tenDigitMatches.filter((n) => n.startsWith("1"));
  const iqamas = tenDigitMatches.filter((n) => n.startsWith("2"));
  const borderNumbers = tenDigitMatches.filter((n) => n.startsWith("3") || n.startsWith("4"));

  const passportMatches = Array.from(
    new Set(
      [...normalized.toUpperCase().matchAll(/\b([A-Z]{1,2}\d{6,9})\b/g)].map((m) => m[1]),
    ),
  );

  let candidates: string[] = [];
  let detectedOtherType: VerifiableIdentityType | null = null;

  if (identityType === "iqama") {
    candidates = iqamas;
    if (candidates.length === 0 && nationalIds.length > 0) {
      detectedOtherType = "national_id";
    }
  } else if (identityType === "national_id") {
    candidates = nationalIds;
    if (candidates.length === 0 && iqamas.length > 0) {
      detectedOtherType = "iqama";
    }
  } else if (identityType === "border_number") {
    candidates = borderNumbers;
    if (candidates.length === 0 && iqamas.length > 0) {
      detectedOtherType = "iqama";
    }
  } else {
    candidates = passportMatches;
  }

  return {
    candidates,
    detectedOtherType,
    extractedExpiryDate: extractExpiryDateFromText(normalized),
  };
}

const IDENTITY_LABEL_AR: Record<VerifiableIdentityType, string> = {
  national_id: "الهوية الوطنية",
  iqama: "الإقامة النظامية",
  passport: "جواز السفر",
  border_number: "رقم الحدود",
};

/**
 * Pure comparison function: compares user-entered ID number against extracted candidates.
 * Re-run immediately whenever the user edits the ID field or switches identityType.
 */
export function compareIdentityWithExtracted(params: {
  enteredNumber: string;
  identityType: VerifiableIdentityType;
  candidates: string[];
  detectedOtherType?: VerifiableIdentityType | null;
  extractedExpiryDate?: string | null;
  confidence?: number;
}): IdentityVerificationResult {
  const {
    enteredNumber,
    identityType,
    candidates,
    detectedOtherType = null,
    extractedExpiryDate = null,
    confidence,
  } = params;

  const cleanEntered = normalizeIdentityValue(enteredNumber, identityType);
  const cleanCandidates = candidates.map((c) => normalizeIdentityValue(c, identityType)).filter(Boolean);
  const typeLabel = IDENTITY_LABEL_AR[identityType];

  if (cleanCandidates.length === 0) {
    if (detectedOtherType) {
      return {
        status: "mismatch",
        extractedNumber: null,
        allCandidates: [],
        extractedExpiryDate,
        detectedOtherType,
        confidence,
        messageAr: `نوع الوثيقة المختار (${typeLabel}) لا يطابق الرقم المقروء في الملف (يبدو أنه ${IDENTITY_LABEL_AR[detectedOtherType]}).`,
      };
    }
    return {
      status: "unreadable",
      extractedNumber: null,
      allCandidates: [],
      extractedExpiryDate,
      detectedOtherType: null,
      confidence,
      messageAr: `تم إرفاق الملف؛ لم يُقرأ رقم ${typeLabel} آلياً — يرجى التحقق البصري من الرقم.`,
    };
  }

  if (!cleanEntered) {
    return {
      status: "extracted_only",
      extractedNumber: cleanCandidates[0],
      allCandidates: cleanCandidates,
      extractedExpiryDate,
      detectedOtherType: null,
      confidence,
      messageAr: `تم استخراج رقم ${typeLabel} من الملف تلقائياً: ${cleanCandidates[0]}`,
    };
  }

  if (cleanCandidates.includes(cleanEntered)) {
    return {
      status: "matched",
      extractedNumber: cleanEntered,
      allCandidates: cleanCandidates,
      extractedExpiryDate,
      detectedOtherType: null,
      confidence,
      messageAr: `تطابق مؤكد: رقم ${typeLabel} (${cleanEntered}) مطابق تماماً للملف المرفق.`,
    };
  }

  return {
    status: "mismatch",
    extractedNumber: cleanCandidates[0],
    allCandidates: cleanCandidates,
    extractedExpiryDate,
    detectedOtherType: null,
    confidence,
    messageAr: `عدم تطابق! الرقم المدخل (${cleanEntered}) يختلف عن الرقم المقروء في الوثيقة (${cleanCandidates[0]}).`,
  };
}

/**
 * Extracts raw text from an uploaded identity file (fast filename + PDF/text scan first,
 * followed by client-side Tesseract.js OCR for image files) and evaluates match status.
 */
export async function verifyIdentityDocumentFile(params: {
  file: File;
  identityType: VerifiableIdentityType;
  enteredNumber: string;
  onProgress?: (pct: number) => void;
}): Promise<{
  rawText: string;
  candidates: string[];
  detectedOtherType: VerifiableIdentityType | null;
  extractedExpiryDate: string | null;
  confidence?: number;
  result: IdentityVerificationResult;
}> {
  const { file, identityType, enteredNumber, onProgress } = params;

  let combinedText = `${file.name}\n`;
  let ocrConfidence: number | undefined;

  // Step 1: Fast scan of PDF / text files (no OCR overhead if readable text exists)
  if (!file.type.startsWith("image/") && file.size <= 8 * 1024 * 1024) {
    try {
      onProgress?.(35);
      const textContent = await file.text();
      combinedText += `\n${textContent}`;
      onProgress?.(100);
    } catch {
      // Binary/unreadable PDF stream
    }
  } else if (file.type.startsWith("image/")) {
    // Step 2: Check filename first; always run Tesseract.js OCR on card image to read real card digits
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      onProgress?.(15);
      worker = await createWorker(["eng", "ara"], 1, {
        logger: (m) => {
          if (m.status === "recognizing text" && onProgress) {
            onProgress(Math.min(95, Math.round(25 + (m.progress || 0) * 70)));
          }
        },
      });
      const ret = await worker.recognize(file);
      const ocrText = (ret.data.text || "").trim();
      ocrConfidence = Number.isFinite(ret.data.confidence)
        ? Math.round(ret.data.confidence)
        : undefined;
      if (ocrText) {
        combinedText += `\n${ocrText}`;
      }
      onProgress?.(100);
    } catch (err) {
      console.warn("Identity card OCR failed:", err);
    } finally {
      await worker?.terminate().catch(() => {});
    }
  }

  const parsed = extractIdentityCandidatesFromText(combinedText, identityType);
  const result = compareIdentityWithExtracted({
    enteredNumber,
    identityType,
    candidates: parsed.candidates,
    detectedOtherType: parsed.detectedOtherType,
    extractedExpiryDate: parsed.extractedExpiryDate,
    confidence: ocrConfidence,
  });

  return {
    rawText: combinedText,
    candidates: parsed.candidates,
    detectedOtherType: parsed.detectedOtherType,
    extractedExpiryDate: parsed.extractedExpiryDate,
    confidence: ocrConfidence,
    result,
  };
}
