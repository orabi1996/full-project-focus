export function canSubmitSelection(ids: readonly string[], requests: readonly { id: string }[], busy: boolean) {
  if (busy || !ids.length) return false;
  const visible = new Set(requests.map((request) => request.id));
  return ids.every((id) => visible.has(id));
}
