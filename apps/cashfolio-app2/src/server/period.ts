import type { FundDetailQuery } from "../shared/reporting/flow-of-funds";
import { startReadBudget } from "./resource-context.server";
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
import {
  buildBreakdownHierarchy as buildBreakdownHierarchyDecimal,
  buildBreakdownItems as buildBreakdownItemsDecimal,
  createBreakdownBucket,
  shouldIncludeTransactionForPeriod,
} from "./period/period-helpers";
import { computeHoldingGainLossForEventSeries as computeHoldingGainLossForEventSeriesDecimal } from "./holdings/events";
import { isMultiUnitTransaction } from "./holdings/transactions";
import {
  getPeriodEndExclusive,
  resolvePeriodSelection,
  type PeriodSpecifier,
} from "./period/period-selection";
import { computeEndOfPeriodBalanceStats as computeEndOfPeriodBalanceStatsDecimal } from "./period/period-balance-stats";
import { normalizeUserLocaleInput } from "../user-locale";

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

export const getPeriodOverview = createServerFn({
  method: "GET",
})
  .validator(
    (data: { accountBookId: string; period?: unknown; locale?: unknown }) => ({
      accountBookId: data.accountBookId,
      period: normalizePeriodValue(data.period),
      locale: normalizeUserLocaleInput(data.locale),
    }),
  )
  .handler(async ({ data }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    const { loadPeriodOverview } =
      await import("./period/overview/period-overview.server");

    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    return loadPeriodOverview(data);
  });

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

export const getFundTransactions = createServerFn({ method: "GET" })
  .validator((data: FundDetailQuery) => {
    if (
      typeof data.accountBookId !== "string" ||
      typeof data.accountId !== "string" ||
      typeof data.revision !== "string" ||
      !isSupportedPeriodValue(data.period) ||
      !["all", "cash"].includes(data.scope) ||
      !["source", "valuation", "clearing"].includes(data.kind) ||
      (data.direction !== undefined &&
        (data.kind !== "source" ||
          !["inflows", "outflows"].includes(data.direction))) ||
      !Number.isSafeInteger(data.page) ||
      data.page < 0
    )
      throw new Error("Invalid flow detail request.");
    return data;
  })
  .handler(async ({ data }) => {
    const { ensureAuthorizedForAccountBookId } =
      await import("../account-books/functions.server");
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    startReadBudget();
    const { loadPeriodOverview } =
      await import("./period/overview/period-overview.server");
    const { detailCollector, fundRevision } =
      await import("./period/flow-of-funds/contributions");
    const { getPeriodCacheGeneration } =
      await import("./period/cache/period-cache.server");
    const details = detailCollector(data);
    const report = await loadPeriodOverview({
      accountBookId: data.accountBookId,
      period: data.period,
      collect: details.collect,
    });
    const generation = await getPeriodCacheGeneration(data);
    if (
      report.flowOfFunds.revision !== data.revision ||
      generation === null ||
      fundRevision(generation, report.periodDateRange) !== data.revision
    ) {
      throw new Error(
        "The report has changed. Refresh it to view transactions.",
      );
    }
    return details.page();
  });
