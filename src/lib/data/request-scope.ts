export function matchesAssignment(
  step: { step_order: number; approver_user_id: string | null; status: string },
  user: string, index: number, company: string | null, ownCompanies: Set<string>, owner: string | null,
) {
  return Boolean(user && company && ownCompanies.has(company) && owner !== user &&
    step.approver_user_id === user && step.status === "pending" && step.step_order === index);
}
