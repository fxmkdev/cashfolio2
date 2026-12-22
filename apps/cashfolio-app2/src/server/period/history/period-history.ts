import { createServerFn } from "@tanstack/react-start";
import { readAccountBookInput } from "../../read-input-validation";
import { getHistoryWindow } from "./history-window";
import { validateHistoryInput } from "./period-history-input";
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

export const getPeriodHistory = createServerFn({ method: "GET" })
  .validator(validateHistoryInput)
  .handler(async ({ data }): Promise<PeriodHistoryBatchResponse> => {
    const { loadHistory } = await import("./history-request.server");
    return loadHistory(data);
  });

export const validateHistoryVisit = createServerFn({ method: "POST" })
  .validator(readAccountBookInput)
  .handler(async ({ data }) => {
    const { readHistoryIdentity } = await import("./history-request.server");
    return readHistoryIdentity(data.accountBookId);
  });
