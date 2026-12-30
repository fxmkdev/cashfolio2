import { status } from "./allocation-status";
import {
  getEffectivePeriodStart,
  tracksFlowValuation,
} from "../period-selection";
import { addUtcDays } from "../../../shared/date";
import { toMoney, type Money } from "../../../shared/money";
import type { FlowOfFunds } from "../../../shared/reporting/flow-of-funds";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import type { GainLossContributionAccumulator } from "../breakdown/period-gains-losses-contributions";
import { buildGainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import type { CashActivity } from "../overview/period-cash-flow";
import type { FlowActivity } from "../overview/flow-valuation";
import { computeEndOfPeriodBalanceStatsWithConvertedBalances } from "../period-balance-stats";
import { buildTransferClearingVirtualHierarchy } from "../transfer-clearing/period-transfer-clearing-hierarchy";
import { allocateCash, cashClearingGroup } from "./cash-allocation";
import { fundRevision, type Collect } from "./contributions";
import {
  row,
  recordAllocation,
  scopeState,
  summarize,
  type ScopeState,
} from "./hierarchy";

type Convert = Parameters<
  typeof computeEndOfPeriodBalanceStatsWithConvertedBalances
>[0]["convertBalanceToReference"];

type ReportArgs = {
  base: PeriodBaseData;
  activity: FlowActivity;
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
};
async function loadOpening(args: ReportArgs) {
  const { base } = args;
  const { selection, referenceCurrency, flowOpening } = base;
  const start = getEffectivePeriodStart(selection);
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
  return { initial, final, opening, raw, start, openingDate, openingBuckets };
}

type Opening = Awaited<ReturnType<typeof loadOpening>>;

function prepareAllocations(
  args: ReportArgs,
  { initial, final, opening }: Opening,
) {
  const { base, all } = args;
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
  const cash = scopeState(
    tracksFlowValuation(base.selection, base.selection.minPeriodDate),
  );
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
  groupById.set("virtual:unattributed", {
    id: "virtual:unattributed",
    name: "Unattributed",
    parentGroupId: null,
  });
  return { groupById, incomplete, cash };
}

// Reference-currency transfers between non-cash accounts need not appear in
// either transaction stream. Both balance snapshots already group by account.
function postedAccounts(base: PeriodBaseData) {
  const posted = new Set<string>();
  if (
    !tracksFlowValuation(base.selection, base.selection.minPeriodDate) ||
    !base.flowOpening
  )
    return posted;
  const excluded = new Map(
    base.flowOpening.balances.map((b) => [b.accountId, b.bookingCount ?? 0]),
  );
  // Recorded gain/loss adjustments are valuations, not movements.
  for (const { accountId } of base.explicitCounterparts)
    excluded.set(accountId, (excluded.get(accountId) ?? 0) + 1);
  for (const { accountId, bookingCount } of base.endOfPeriodRawBalances)
    if (bookingCount && bookingCount > (excluded.get(accountId) ?? 0))
      posted.add(accountId);
  return posted;
}

function allocateAll(
  { all, contributions, activity, base }: ReportArgs,
  incomplete: Set<string>,
  cash: ScopeState,
) {
  const posted = postedAccounts(base);
  for (const contribution of contributions) {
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
  for (const [id, entry] of all.allocation) {
    const a = entry.amounts;
    if (!incomplete.has(id)) {
      // Reconciliation always uses the original change and recorded G/L.
      a.change = a.closing.minus(a.opening);
      a.movement = a.change.minus(a.valuation);
    }
    if (!all.trackMissing) continue;
    const priced = activity.pricedMovements.get(id);
    const gains = activity.gains.gainsLosses;
    const valuedGain = gains.valued.has(id) || !a.valuation.isZero();
    entry.valuationStatus = status(valuedGain, gains.missing.has(id));
    if (incomplete.has(id)) {
      // A missing boundary leaves the reconciliation change uncomputed.
      // Only the independently priced movement and gain are available.
      entry.availableChange = a.valuation.plus(priced ?? 0);
      entry.changeStatus = status(priced !== undefined || valuedGain, true);
    } else if (
      !a.opening.isZero() ||
      !a.closing.isZero() ||
      valuedGain ||
      priced !== undefined ||
      posted.has(id)
    ) {
      entry.changeStatus = "valued";
    }
    if (
      incomplete.has(id) ||
      activity.gains.gainsLosses.missing.has(id) ||
      activity.missingMovements.has(id)
    ) {
      // The residual can contain unseparated gains. Only independently
      // priced trades and carried basis contribute to the display subtotal.
      all.partial = true;
      entry.availableMovement = priced ?? toMoney(0);
      recordAllocation(all, id, false);
      if (priced !== undefined) recordAllocation(all, id, true);
    } else {
      const cashStatus = cash.allocation.get(id)?.allocationStatus;
      if (
        !a.movement.isZero() ||
        priced !== undefined ||
        posted.has(id) ||
        cashStatus === "valued" ||
        cashStatus === "partial"
      )
        recordAllocation(all, id, true);
    }
  }
}

async function collectClearing(
  { base, collect, convert }: ReportArgs,
  { openingBuckets, openingDate }: Opening,
) {
  const { selection, referenceCurrency } = base;
  if (collect) {
    for (const [buckets, date, sign] of [
      [openingBuckets, openingDate, 1],
      [base.transferClearingUnitBuckets, selection.to, -1],
    ] as const) {
      for (const bucket of buckets) {
        for (const b of bucket.bookings) {
          if (!b.transactionId) continue;
          const amount = await convert({ ...b, referenceCurrency, date });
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
}

export async function buildFundsReport(args: ReportArgs): Promise<FlowOfFunds> {
  const { base, all, collect } = args;
  const { selection, referenceCurrency, flowOpening } = base;
  const opening = await loadOpening(args);
  const { start, openingDate, openingBuckets, raw } = opening;
  const { groupById, incomplete, cash } = prepareAllocations(args, opening);
  await collectClearing(args, opening);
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
  allocateAll(args, incomplete, cash);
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
    revision: fundRevision(flowOpening?.revision ?? "", {
      from: selection.from.toISOString(),
      to: selection.to.toISOString(),
    }),
    all: summarize(all, context, args.stats.savings, {
      valuation: args.stats.gainsLosses,
      closing: args.stats.endOfPeriodNetWorth,
    }),
    cash: summarize(cash, context, args.cashFlow),
  };
}
