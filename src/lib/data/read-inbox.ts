// Never retry permission, network or unrelated schema failures with another scope.
export async function readInbox<T extends { error?: { code?: string; message?: string } | null }>(
  query: (legacy: boolean) => PromiseLike<T>,
): Promise<T> {
  const result = await query(false);
  const error = result.error;
  if (error?.code === "42703" && /\bcompany_id\b/i.test(error.message ?? "")) {
    return query(true);
  }
  return result;
}
