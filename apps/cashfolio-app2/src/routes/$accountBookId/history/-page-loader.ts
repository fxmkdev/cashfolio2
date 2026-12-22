import {
  getPeriodHistory,
  validateHistoryVisit,
} from "@/server/period-history";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type { HistoryBatchRequest } from "./-history-loading";

function markFirst(name: string) {
  if (
    import.meta.env.MODE === "e2e" &&
    import.meta.env.VITE_HISTORY_BENCHMARK === "1" &&
    !performance.getEntriesByName(name).length
  )
    performance.mark(name);
}

export async function validateVisit(
  accountBookId: string,
  signal: AbortSignal,
) {
  markFirst("history:request");
  const result = await validateHistoryVisit({
    data: { accountBookId },
    signal,
    fetch: fetchWithResourceErrors,
  });
  markFirst("history:response");
  return result;
}

export async function loadHistoryBatch(args: HistoryBatchRequest) {
  markFirst("history:request");
  const result = await getPeriodHistory({
    signal: args.signal,
    fetch: fetchWithResourceErrors,
    data: {
      accountBookId: args.accountBookId,
      before: args.before,
      pageSize: args.pageSize,
      granularity: args.mode,
      scopedMetric: args.scopedMetric,
      cashFlowScope: args.cashFlowScope,
      incomeScope: args.incomeScope,
      expenseScope: args.expenseScope,
      gainLossScope: args.gainLossScope,
      netWorthScope: args.netWorthScope,
      locale: args.locale,
    },
  });
  markFirst("history:response");
  return result;
}
