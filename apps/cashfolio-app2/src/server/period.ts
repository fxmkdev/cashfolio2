import {
  completeRead,
  stepInput,
  type ReadCursor,
} from "./valuation/history/continuation";
import { runPriceRead } from "./valuation/history/work.server";
import type { FlowComparisonMode } from "../shared/reporting/comparison-calendar";
import type { FundDetailQuery } from "../shared/reporting/flow-of-funds";
import {
  readBreakdownComparisonInput,
  readFundDetailInput,
  readPeriodInput,
  readPeriodOverviewInput,
  type PeriodOverviewRequest,
} from "./period/period-input-validation";
import { startReadBudget } from "./resource-context.server";
import type { PeriodReadRequest } from "./read-input-validation";
import { toNumericMoney } from "./money-boundary";
import { createServerFn } from "@tanstack/react-start";
import {
  DEFAULT_PERIOD_VALUE,
  isSupportedPeriodValue,
  normalizePeriodValue,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_LAST_YEAR,
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_VALUES,
  PERIOD_PRESET_YTD,
  type PeriodPresetValue,
} from "../shared/reporting/period";
import { buildBreakdownHierarchy as buildBreakdownHierarchyDecimal } from "./period/breakdown/period-breakdown-hierarchy";
import {
  buildBreakdownItems as buildBreakdownItemsDecimal,
  createBreakdownBucket,
} from "./period/breakdown/period-breakdown-buckets";
import { shouldIncludeTransactionForPeriod } from "./period/period-helpers";
import { computeHoldingGainLossForEventSeries as computeHoldingGainLossForEventSeriesDecimal } from "./holdings/events";
import { isMultiUnitTransaction } from "./holdings/transactions";
import {
  getPeriodEndExclusive,
  resolvePeriodSelection,
  type PeriodSpecifier,
} from "./period/period-selection";
import { computeEndOfPeriodBalanceStats as computeEndOfPeriodBalanceStatsDecimal } from "./period/period-balance-stats";

export {
  DEFAULT_PERIOD_VALUE,
  isSupportedPeriodValue,
  normalizePeriodValue,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_LAST_YEAR,
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_VALUES,
  PERIOD_PRESET_YTD,
};
export type { PeriodPresetValue };
export type { PeriodSpecifier };
export {
  getPeriodEndExclusive,
  createBreakdownBucket,
  isMultiUnitTransaction,
  resolvePeriodSelection,
  shouldIncludeTransactionForPeriod,
};

const getPeriodOverviewStep = createServerFn({
  method: "GET",
})
  .validator((data: PeriodOverviewRequest & ReadCursor) =>
    stepInput(data, readPeriodOverviewInput(data)),
  )
  .handler(async ({ data: { query: data, continuation } }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    const { loadPeriodOverview } =
      await import("./period/overview/period-overview.server");

    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return runPriceRead("getPeriodOverview", data, continuation, () =>
      loadPeriodOverview(data),
    );
  });
export const getPeriodOverview = completeRead(getPeriodOverviewStep);

export const getBreakdownAverages = createServerFn({ method: "GET" })
  .validator((data: PeriodReadRequest) => readPeriodInput(data))
  .handler(async ({ data }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    const { loadBreakdownAverages } =
      await import("./period/breakdown/breakdown-averages.server");
    return loadBreakdownAverages(data);
  });

const getBreakdownComparisonsStep = createServerFn({ method: "GET" })
  .validator(
    (data: PeriodReadRequest & { mode: FlowComparisonMode } & ReadCursor) =>
      stepInput(data, readBreakdownComparisonInput(data)),
  )
  .handler(async ({ data: { query: data, continuation } }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    const { loadBreakdownAverages } =
      await import("./period/breakdown/breakdown-averages.server");
    return runPriceRead("getBreakdownComparisons", data, continuation, () =>
      loadBreakdownAverages(data),
    );
  });
export const getBreakdownComparisons = completeRead(
  getBreakdownComparisonsStep,
);

export function buildBreakdownHierarchy(
  args: Parameters<typeof buildBreakdownHierarchyDecimal>[0],
) {
  return toNumericMoney(buildBreakdownHierarchyDecimal(args));
}

export function buildBreakdownItems(
  args: Parameters<typeof buildBreakdownItemsDecimal>[0],
) {
  return toNumericMoney(buildBreakdownItemsDecimal(args));
}

export async function computeEndOfPeriodBalanceStats(
  args: Parameters<typeof computeEndOfPeriodBalanceStatsDecimal>[0],
) {
  return toNumericMoney(await computeEndOfPeriodBalanceStatsDecimal(args));
}

export function computeHoldingGainLossForEventSeries(
  args: Parameters<typeof computeHoldingGainLossForEventSeriesDecimal>[0],
) {
  return toNumericMoney(computeHoldingGainLossForEventSeriesDecimal(args));
}

const getFundTransactionsStep = createServerFn({ method: "GET" })
  .validator((data: FundDetailQuery & ReadCursor) =>
    stepInput(data, readFundDetailInput(data)),
  )
  .handler(async ({ data: { query: data, continuation } }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return runPriceRead("getFundTransactions", data, continuation, async () => {
      const { loadPeriodOverview } =
        await import("./period/overview/period-overview.server");
      const { detailCollector, fundRevision } =
        await import("./period/flow-of-funds/contributions");
      const { tryReadBookRevision } =
        await import("./book-cache/context.server");
      const details = detailCollector(data);
      const report = await loadPeriodOverview({
        accountBookId: data.accountBookId,
        period: data.period,
        collect: details.collect,
      });
      const generation = await tryReadBookRevision(data);
      if (
        report.flowOfFunds.revision !== data.revision ||
        generation === null ||
        fundRevision(generation, report.periodDateRange) !== data.revision
      ) {
        throw new Error(
          "The dashboard has changed. Refresh it to view transactions.",
        );
      }
      return details.page();
    });
  });
export const getFundTransactions = completeRead(getFundTransactionsStep);
