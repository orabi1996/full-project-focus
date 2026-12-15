export function missingLetterPay(type: string, basic: unknown, total: unknown) {
  const valid = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
  switch (type) {
    case "employment_contract":
    case "salary_certificate": return !valid(basic) || !valid(total);
    case "bank_account_letter":
    case "embassy_visa_letter": return !valid(total);
    default: return false;
  }
}
