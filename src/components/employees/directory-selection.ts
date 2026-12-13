// Keep table and card selections interchangeable only for the same result page.
export function directorySelectionScope(filters: object, rows: readonly { id: string }[]) {
  return JSON.stringify([filters, rows.map((row) => row.id)]);
}
