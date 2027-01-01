export function requestProblem(
  type: string,
  start: string,
  end: string,
  amount: number | "",
  duration: number | "",
) {
  if (
    ["leave", "attendance_correction", "overtime", "permission_request"].includes(type) &&
    !start
  ) {
    return "حدّد تاريخ الطلب";
  }
  if (type === "leave" && (!end || end < start)) {
    return "حدّد نهاية الإجازة في تاريخ البدء أو بعده";
  }
  if (
    ["expense_claim", "loan_advance", "aid_allowance"].includes(type) &&
    (!amount || amount <= 0 || !Number.isFinite(amount))
  ) {
    return "أدخل مبلغًا أكبر من صفر";
  }
  if (
    ["attendance_correction", "overtime", "permission_request"].includes(type) &&
    duration !== "" &&
    (!Number.isFinite(duration) || duration <= 0)
  ) {
    return "أدخل مدة أكبر من صفر";
  }
  return "";
}

export function eligiblePeer(
  person: { id: string; user_id: string | null; company_id: string | null; status: string },
  owner: { id: string; user_id: string | null; company_id: string | null },
) {
  return Boolean(
    owner.company_id &&
      owner.company_id === person.company_id &&
      owner.user_id &&
      person.user_id &&
      person.user_id !== owner.user_id &&
      person.id !== owner.id &&
      person.status === "active",
  );
}
