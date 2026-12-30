import {
  completeRead,
  stepInput,
  type ReadCursor,
} from "../../valuation/history/continuation";
import { createServerFn } from "@tanstack/react-start";
import { readAccountBookInput } from "../../read-input-validation";
import { getHistoryWindow } from "./history-window";
import {
  validateHistoryInput,
  type HistoryInput,
} from "./period-history-input";
import type {
  PeriodHistoryBatchResponse,
  PeriodHistoryGranularity,
} from "./period-history-types";

export type {
  HistoryIdentity,
  PeriodHistoryBatchResponse,
  PeriodHistoryGranularity,
  PeriodHistoryPoint,
  PeriodHistoryOpeningBalancePoint,
  PeriodHistoryResponse,
} from "./period-history-types";

export function buildHistoryPeriodValues(args: {
  granularity: PeriodHistoryGranularity;
  minDate: Date;
  maxDate: Date;
}): string[] {
  return getHistoryWindow(args).values;
}

type HistoryRequest = {
  accountBookId: string;
  granularity: unknown;
} & Partial<Record<keyof HistoryInput, unknown>>;

const historyStep = createServerFn({ method: "GET" })
  .validator((data: HistoryRequest & ReadCursor) =>
    stepInput(data, validateHistoryInput(data)),
  )
  .handler(async ({ data }) => {
    const { loadHistory } = await import("./history-request.server");
    return loadHistory(data.query, data.continuation);
  });
export const getPeriodHistory = completeRead<
  HistoryRequest,
  PeriodHistoryBatchResponse | { continuation: string }
>(historyStep);

export const validateHistoryVisit = createServerFn({ method: "POST" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    const { readHistoryIdentity } = await import("./history-request.server");
    return readHistoryIdentity(data.accountBookId);
  });
