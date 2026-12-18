export function validMoney(amount: number) {
  return Number.isFinite(amount) && amount > 0 && Number.isSafeInteger(Math.round(amount * 100))
    && Number(amount.toFixed(2)) === amount;
}

export function claimTotals(lines: readonly { currency: string; amount: number }[]) {
  const sums = new Map<string, number>();
  for (const { currency, amount } of lines) {
    sums.set(currency, (sums.get(currency) ?? 0) + (validMoney(amount) ? Math.round(amount * 100) : 0));
  }
  return Array.from(sums, ([currency, cents]) => ({ currency, amount: cents / 100 }));
}

export function assetConflict(rows: readonly { assetTag?: string; serialNumber?: string }[], tag: string, serial: string) {
  const key = (value?: string) => value?.trim().toUpperCase();
  if (key(tag) && rows.some(row => key(row.assetTag) === key(tag))) return "رمز الأصل مستخدم بالفعل";
  if (key(serial) && rows.some(row => key(row.serialNumber) === key(serial))) return "الرقم التسلسلي مستخدم بالفعل";
  return "";
}
