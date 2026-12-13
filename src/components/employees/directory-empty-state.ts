// The server returns a filtered total, even for an unsuccessful search.
export function isEmptyDirectory(total: number, hasCriteria: boolean) {
  return total === 0 && !hasCriteria;
}
