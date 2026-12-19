import { ResourceLimitError, rethrowResourceError } from "../../resource-error";
import {
  checkResourceBudget,
  consumeProviderAttempt,
  getResourceSignal,
} from "../../resource-context.server";
import {
  logProviderWarn,
  toSafeProviderErrorMessage,
  type ProviderLogContext,
} from "../provider-logging";
import { type ValuationProviderRequestOutcome } from "../provider-usage.server";

export type RecordProviderAttempt = (args: {
  outcome: ValuationProviderRequestOutcome;
  httpStatus?: number;
  errorMessage?: string;
}) => Promise<void>;

export async function fetchProviderResponse(args: {
  url: string;
  timeoutMs: number;
  timeoutMessage: string;
  requestContext: ProviderLogContext;
  recordUsage: RecordProviderAttempt;
}): Promise<Response> {
  // A missing benchmark quote must fail the load before any HTTP attempt.
  if (__E2E_BUILD__ && process.env.HISTORY_BENCHMARK === "1")
    throw new ResourceLimitError(
      "History benchmark blocked a provider request.",
      503,
      0,
    );
  consumeProviderAttempt();
  const requestSignal = getResourceSignal();
  const signal = AbortSignal.any([
    AbortSignal.timeout(args.timeoutMs),
    ...(requestSignal ? [requestSignal] : []),
  ]);

  try {
    return await fetch(args.url, { signal });
  } catch (error) {
    rethrowResourceError(error);
    checkResourceBudget();
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.name === "TimeoutError")
    ) {
      const timeoutError = new Error(args.timeoutMessage);
      await args.recordUsage({
        outcome: "TIMEOUT",
        errorMessage: timeoutError.message,
      });
      logProviderWarn(timeoutError.message, {
        ...args.requestContext,
        timeoutMs: args.timeoutMs,
        outcome: "timeout",
      });
      throw timeoutError;
    }
    await args.recordUsage({
      outcome: "REQUEST_ERROR",
      errorMessage: toSafeProviderErrorMessage(error),
    });
    logProviderWarn("Valuation provider request failed", {
      ...args.requestContext,
      outcome: "requestError",
      error: toSafeProviderErrorMessage(error),
    });
    throw error;
  }
}
