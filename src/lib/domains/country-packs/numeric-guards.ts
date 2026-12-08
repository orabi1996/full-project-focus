// ============================================================================
// MADARX ENTERPRISE WORKFORCE PLATFORM
// SHARED NUMERIC, ROUNDING & DATE DEFENSIVE GUARDS FOR COUNTRY PACKS
// src/lib/domains/country-packs/numeric-guards.ts
// ============================================================================

/**
 * Sanitizes a monetary or quantity input to a finite, non-negative number.
 * Returns 0 for NaN, +/-Infinity, or negative numbers.
 */
export function sanitizeNonNegativeNumber(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value;
}

/**
 * Deterministic HALF_UP (half away from zero) decimal rounding with IEEE-754
 * ULP drift tolerance and negative-zero normalization.
 * Returns 0 for non-finite inputs (NaN, Infinity, -Infinity).
 */
export function roundHalfUp(amount: number, precision: number = 2): number {
  if (!Number.isFinite(amount)) return 0;
  const safePrecision = Number.isInteger(precision) && precision >= 0 && precision <= 6 ? precision : 2;
  const factor = 10 ** safePrecision;
  const sign = amount < 0 ? -1 : 1;
  const scaled = Math.abs(amount) * factor;
  const rounded = (Math.floor(scaled + 0.5 + Number.EPSILON * 8 * Math.max(1, scaled)) / factor) * sign;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Parses an ISO date string (YYYY-MM-DD or full ISO timestamp) strictly without
 * allowing invalid calendar rollovers like 2026-02-31.
 */
export function parseValidDate(dateStr: string | null | undefined): Date | null {
  if (typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}
