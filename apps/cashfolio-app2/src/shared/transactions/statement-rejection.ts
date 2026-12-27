const reasons = [
  "invalid",
  "minimum",
  "sum",
  "unitMismatch",
  "incomeDebit",
  "expenseCredit",
  "gainLossPair",
  "opening",
] as const;
export type StatementRejection =
  { reason: (typeof reasons)[number] } | { reason: "earlyDate"; date: string };

export function statementRejection(
  error: unknown,
): StatementRejection | undefined {
  if (
    typeof error !== "object" ||
    !error ||
    !("code" in error) ||
    error.code !== "statementRejected" ||
    !("reason" in error)
  )
    return;
  if (
    error.reason === "earlyDate" &&
    "date" in error &&
    typeof error.date === "string"
  )
    return { reason: "earlyDate", date: error.date };
  const reason = reasons.find((value) => value === error.reason);
  return reason ? { reason } : undefined;
}
