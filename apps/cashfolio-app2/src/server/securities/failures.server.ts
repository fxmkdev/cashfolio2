import type { HistoryFailure } from "@/shared/securities/failures";

export class SecuritiesError extends Error {
  readonly reason: HistoryFailure;
  constructor(reason: HistoryFailure, message: string) {
    super(message);
    this.reason = reason;
  }
}

// Only send the known reason to the UI. Leave request cancellation and
// resource errors to the standard server-function handling.
export function rethrowSecuritiesError(error: unknown): never {
  if (error instanceof SecuritiesError)
    throw { code: "securities", reason: error.reason };
  throw error;
}
