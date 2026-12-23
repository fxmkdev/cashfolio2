import { addUtcDays } from "../../../shared/date";
import { toMoney, type Money } from "../../../shared/money";
import type { FlowOfFunds } from "../../../shared/reporting/flow-of-funds";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import type { GainLossContributionAccumulator } from "../breakdown/period-gains-losses-contributions";
import { buildGainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import type { CashActivity } from "../overview/period-cash-flow";
import { computeEndOfPeriodBalanceStatsWithConvertedBalances } from "../period-balance-stats";
import { buildTransferClearingVirtualHierarchy } from "../transfer-clearing/period-transfer-clearing-hierarchy";
import { allocateCash, cashClearingGroup } from "./cash-allocation";
import type { Collect } from "./contributions";
import { row, scopeState, summarize, type ScopeState } from "./hierarchy";

type Convert = Parameters<
  typeof computeEndOfPeriodBalanceStatsWithConvertedBalances
>[0]["convertBalanceToReference"];

export async function buildFundsReport(args: {
  base: PeriodBaseData;
  all: ScopeState;
  activities: CashActivity[];
  collect?: Collect;
  convert: Convert;
  closing: Map<string, Money | null>;
  contributions: GainLossContributionAccumulator[];
  cashFlow: Money;
  stats: { savings: Money; gainsLosses: Money; endOfPeriodNetWorth: Money };
  skipped: number;
  cashSkipped: number;
}): Promise<FlowOfFunds> {
  const { base, all, collect } = args;
  const { selection, referenceCurrency, flowOpening } = base;
  const start =
    !selection.isBeforeAccountBookStart &&
    selection.minPeriodDate > selection.from
      ? selection.minPeriodDate
      : selection.from;
  const openingDate = addUtcDays(start, -1);
  const openingBuckets = flowOpening?.clearing ?? [];
  const initial = buildTransferClearingVirtualHierarchy({
    unitBuckets: openingBuckets,
    includeZeroBalances: true,
  });
  const final = buildTransferClearingVirtualHierarchy({
    unitBuckets: base.transferClearingUnitBuckets,
    includeZeroBalances: true,
  });
  const raw = new Map(
    (flowOpening?.balances ?? base.initialHoldingBalances).map((b) => [
      b.accountId,
      b.rawBalance,
    ]),
  );
  for (const [id, value] of initial.rawBalanceByVirtualAccountId)
    raw.set(id, value);
  const opening = await computeEndOfPeriodBalanceStatsWithConvertedBalances({
    accounts: [
      ...base.baseAssetLiabilityAccounts,
      ...initial.virtualAccounts.filter((a) => !raw.get(a.id)?.isZero()),
    ],
    rawBalanceByAccountId: raw,
    periodEnd: openingDate,
    referenceCurrency,
    convertBalanceToReference: args.convert,
  });
  const clearingIds = new Set(
    [...initial.virtualAccounts, ...final.virtualAccounts].map(
      (account) => account.id,
    ),
  );
  const accounts = new Map(
    [
      ...base.baseAssetLiabilityAccounts,
      ...initial.virtualAccounts,
      ...final.virtualAccounts,
    ].map((a) => [a.id, a]),
  );
  const groupById = new Map(
    [
      ...base.allAccountGroups,
      ...initial.virtualGroups,
      ...final.virtualGroups,
      cashClearingGroup,
    ].map((g) => [g.id, g]),
  );
  const cash = scopeState();
  cash.partial = !!args.cashSkipped;
  all.partial = !!(args.skipped - args.cashSkipped || opening.skippedCount);
  const cashIds = new Set(
    base.baseAssetLiabilityAccounts
      .filter((a) => a.isCashAccount)
      .map((a) => a.id),
  );
  const incomplete = new Set<string>();
  for (const [id, account] of accounts) {
    const from = opening.convertedBalanceByAccountId.get(id),
      to = args.closing.get(id);
    if (from === null || to === null) incomplete.add(id);
    const a = row(
      all.allocation,
      account,
      clearingIds.has(id) ? "clearing" : "ledger",
    );
    a.opening = toMoney(from ?? 0);
    a.closing = toMoney(to ?? 0);
    if (cashIds.has(id)) {
      const c = row(cash.allocation, account, "ledger");
      c.opening = a.opening;
      c.closing = a.closing;
      if (incomplete.has(id)) cash.partial = true;
    }
  }
  for (const contribution of args.contributions) {
    const {
      accountId: id,
      realizedGainLoss,
      unrealizedGainLoss,
    } = contribution;
    const a =
      all.allocation.get(id)?.amounts ??
      row(all.allocation, {
        id,
        name: contribution.accountName,
        groupId: "virtual:unattributed",
      });
    a.valuation = a.valuation.plus(realizedGainLoss).plus(unrealizedGainLoss);
  }
  groupById.set("virtual:unattributed", {
    id: "virtual:unattributed",
    name: "Unattributed",
    parentGroupId: null,
  });
  for (const [id, { amounts: a }] of all.allocation) {
    if (incomplete.has(id)) continue;
    // The canonical account G/L already includes recorded amounts, carried
    // basis and execution residuals. Remove it once to isolate reallocations.
    a.change = a.closing.minus(a.opening);
    a.movement = a.change.minus(a.valuation);
  }
  if (collect) {
    for (const [buckets, date, sign] of [
      [openingBuckets, openingDate, 1],
      [base.transferClearingUnitBuckets, selection.to, -1],
    ] as const) {
      for (const bucket of buckets) {
        for (const b of bucket.bookings) {
          if (!b.transactionId) continue;
          const amount = await args.convert({ ...b, referenceCurrency, date });
          if (amount)
            collect({
              scope: "all",
              kind: "clearing",
              transactionId: b.transactionId,
              accountId: "virtual:transfer-clearing:account:" + bucket.unitKey,
              amount: amount.times(sign),
              description: b.transactionDescription,
              date: b.date,
            });
        }
      }
    }
  }
  await allocateCash({
    scope: cash,
    activities: args.activities,
    collect,
    start,
    end: selection.queryEndExclusive,
    openingDate,
    closingDate: selection.to,
    openingRaw: raw,
    accounts: base.baseAssetLiabilityAccounts,
    incomplete,
    convert: async (leg) => {
      const value = await args.convert({ ...leg, referenceCurrency });
      return value === null ? null : toMoney(value);
    },
  });
  const context = {
    groupById,
    assetClasses: base.assetClasses,
    attribution: buildGainLossAccountAttribution(
      {
        ...base,
        transferClearingUnitBuckets: [
          ...openingBuckets,
          ...base.transferClearingUnitBuckets,
        ],
      },
      args.contributions,
    ),
  };
  return {
    revision: flowOpening?.revision ?? "",
    all: summarize(all, context, args.stats.savings, {
      valuation: args.stats.gainsLosses,
      closing: args.stats.endOfPeriodNetWorth,
    }),
    cash: summarize(cash, context, args.cashFlow),
  };
}
