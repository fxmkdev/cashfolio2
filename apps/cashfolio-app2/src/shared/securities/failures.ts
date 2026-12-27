const providerFailures = [
  "configuration",
  "credentials",
  "subscription",
  "quota",
  "malformed",
] as const;

export type ProviderFailure = (typeof providerFailures)[number];
export type HistoryFailure = ProviderFailure | "expired" | "missing-mic";

function failureReason(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "securities" &&
    "reason" in error
  )
    return error.reason;
}

export function providerFailure(error: unknown): ProviderFailure | undefined {
  const reason = failureReason(error);
  return providerFailures.find((candidate) => candidate === reason);
}

export function historyFailure(error: unknown): HistoryFailure | undefined {
  const reason = failureReason(error);
  return reason === "expired" || reason === "missing-mic"
    ? reason
    : providerFailure(error);
}
