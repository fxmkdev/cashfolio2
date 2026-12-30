import { AccountType, Unit } from "../../../.prisma-client/enums";
import {
  moneyAdd,
  moneySubtract,
  moneySum,
  toMoney,
  type Money,
} from "../../../shared/money";
import {
  applyHoldingTransactionsToGainLossState,
  finalizeHoldingGainLossState,
  initializeHoldingGainLossState,
} from "../../holdings/engine.server";
import type {
  HoldingAccountGainLoss,
  HoldingSkippedItem,
  HoldingGainLossWorkingState,
  HoldingTransactionBooking,
} from "../../holdings/types";
import {
  accumulateGainLossContribution,
  type GainLossContributionAccumulator,
} from "../breakdown/period-gains-losses-contributions";

import { isNearZero } from "../../holdings/quantity-policy";
import { isExplicitGainLossBooking } from "../../holdings/common";
import { applyNonRealizingExecutionToLots } from "../../holdings/mixed-transfer";
import type {
  HoldingRateConvertibleAccount,
  HoldingTransaction,
  HoldingLot,
} from "../../holdings/types";
import type { TransferClearingUnitBucket } from "../transfer-clearing/period-transfer-clearing.server";
import {
  computeExecutionResidualRealization,
  type ExecutionResidualContribution,
} from "./period-execution-residuals";

import type { PeriodBaseExecutionResidualTransaction } from "../base-data/period-base-data-types";

import type { FlowActivity } from "../overview/flow-valuation";

type PeriodHoldingGainLossArgs = {
  onGainActivity?: FlowActivity["recordGain"];
  movements?: Pick<FlowActivity, "pricedMovements" | "missingMovements">;
  periodStart: Date;
  periodEndExclusive: Date;
  periodEnd: Date;
  initialHoldingDate: Date;
  referenceCurrency: string;
  transferClearingBatchSize: number;
  holdingAccounts: HoldingRateConvertibleAccount[];
  transferClearingHoldingAccounts: HoldingRateConvertibleAccount[];
  transferClearingUnitBuckets: TransferClearingUnitBucket[];
  assetLiabilityAccountNameById: Map<string, string>;
  gainsLossesContributionByKey: Map<string, GainLossContributionAccumulator>;
  initialHoldingBalances: Array<{
    accountId: string;
    rawBalance: Money;
  }>;
  holdingTransactions: Array<
    HoldingTransaction & {
      id?: string;
    }
  >;
  executionResidualTransactions: PeriodBaseExecutionResidualTransaction[];
  onExecutionResidual?: (contribution: ExecutionResidualContribution) => void;
  resolveRate: (input: {
    unit: Unit;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
    date: Date;
  }) => Promise<Money | null>;
  convertBookingToReference: (booking: {
    value: Money;
    unit: Unit;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
    date: Date;
  }) => Promise<Money | null>;
};

export async function computePeriodHoldingGainLoss(
  args: PeriodHoldingGainLossArgs,
) {
  const holdingAccountIds = args.holdingAccounts.map((account) => account.id);
  const holdingAccountIdSet = new Set(holdingAccountIds);
  const trackedHoldingAccounts = [
    ...args.holdingAccounts,
    ...args.transferClearingHoldingAccounts,
  ];

  let holdingGainLossSplit = {
    realizedGainLoss: toMoney(0),
    unrealizedGainLoss: toMoney(0),
    convertedCount: 0,
    skippedCount: 0,
  };

  if (trackedHoldingAccounts.length > 0) {
    holdingGainLossSplit = await computeTrackedPeriodHoldings(
      args,
      trackedHoldingAccounts,
    );
  }
  const executionResidualRealization =
    await computeExecutionResidualRealization({
      transactions: args.executionResidualTransactions,
      periodStart: args.periodStart,
      periodEndExclusive: args.periodEndExclusive,
      referenceCurrency: args.referenceCurrency,
      trackedHoldingAccountIdSet: holdingAccountIdSet,
      assetLiabilityAccountIdSet: new Set(
        args.assetLiabilityAccountNameById.keys(),
      ),
      convertBookingToReference: args.convertBookingToReference,
      onContribution: createPeriodResidualContribution(args),
      onGainActivity: args.onGainActivity,
    });

  return {
    realizedGainLoss: moneyAdd(
      holdingGainLossSplit.realizedGainLoss,
      executionResidualRealization.realizedGainLoss,
    ),
    unrealizedGainLoss: holdingGainLossSplit.unrealizedGainLoss,
    convertedCount:
      holdingGainLossSplit.convertedCount +
      executionResidualRealization.convertedCount,
    skippedCount:
      holdingGainLossSplit.skippedCount +
      executionResidualRealization.skippedCount,
  };
}

function buildInitialPeriodHoldingBalances(args: PeriodHoldingGainLossArgs) {
  const initialHoldingBalanceByAccountId = new Map<string, Money>();
  for (const balance of args.initialHoldingBalances) {
    initialHoldingBalanceByAccountId.set(balance.accountId, balance.rawBalance);
  }

  for (const unitBucket of args.transferClearingUnitBuckets) {
    if (!unitBucket.isNonReferenceUnit) {
      continue;
    }

    const openingPostedBalance = unitBucket.bookings
      .filter((booking) => booking.date < args.periodStart)
      .map((booking) => booking.value);
    const openingBalance = moneySubtract(0, moneySum(openingPostedBalance));
    if (isNearZero(openingBalance)) {
      continue;
    }

    initialHoldingBalanceByAccountId.set(
      `virtual:transfer-clearing:account:${unitBucket.unitKey}`,
      openingBalance,
    );
  }

  return initialHoldingBalanceByAccountId;
}

async function applyTransferClearingTransactions(
  args: PeriodHoldingGainLossArgs,
  holdingGainLossState: HoldingGainLossWorkingState,
  onSkippedItem: (item: HoldingSkippedItem) => void,
) {
  const pending = new Map<string, string>();
  const transferClearingTransactionBatch: HoldingTransaction[] = [];
  const flushTransferClearingTransactionBatch = async () => {
    if (transferClearingTransactionBatch.length === 0) {
      return;
    }

    await applyHoldingTransactionsToGainLossState({
      state: holdingGainLossState,
      onSkippedItem,
      transactions: transferClearingTransactionBatch,
      periodStart: args.periodStart,
      periodEndExclusive: args.periodEndExclusive,
      convertBookingToReference: ({ id: _id, ...booking }) =>
        args.convertBookingToReference(booking),
    });
    transferClearingTransactionBatch.length = 0;
  };

  for (const unitBucket of args.transferClearingUnitBuckets) {
    if (!unitBucket.isNonReferenceUnit) {
      continue;
    }

    const transferClearingHoldingAccountId = `virtual:transfer-clearing:account:${unitBucket.unitKey}`;
    for (const booking of unitBucket.bookings) {
      if (
        booking.date < args.periodStart ||
        booking.date >= args.periodEndExclusive ||
        isNearZero(booking.value)
      ) {
        continue;
      }

      if (
        args.movements &&
        booking.postedAccountId &&
        holdingGainLossState.stateByHoldingAccountId.has(
          booking.postedAccountId,
        )
      )
        pending.set(booking.id, booking.postedAccountId);
      transferClearingTransactionBatch.push({
        bookings: [
          toTransferClearingHoldingBooking(
            transferClearingHoldingAccountId,
            booking,
          ),
        ],
      });

      if (
        transferClearingTransactionBatch.length >=
        args.transferClearingBatchSize
      ) {
        await flushTransferClearingTransactionBatch();
      }
    }
  }

  await flushTransferClearingTransactionBatch();
  return pending;
}

function createPeriodHoldingContribution(
  args: PeriodHoldingGainLossArgs,
): (gainLossByAccount: HoldingAccountGainLoss) => void {
  return (gainLossByAccount) => {
    accumulateGainLossContribution({
      byKey: args.gainsLossesContributionByKey,
      sourceKind: "HOLDING",
      accountId: gainLossByAccount.accountId,
      accountName:
        args.assetLiabilityAccountNameById.get(gainLossByAccount.accountId) ??
        "Unknown account",
      unit: gainLossByAccount.unit,
      currency: gainLossByAccount.currency,
      cryptocurrency: gainLossByAccount.cryptocurrency,
      symbol: gainLossByAccount.symbol,
      tradeCurrency: gainLossByAccount.tradeCurrency,
      realizedGainLoss: gainLossByAccount.realizedGainLoss,
      unrealizedGainLoss: gainLossByAccount.unrealizedGainLoss,
    });
  };
}

function createPeriodResidualContribution(
  args: PeriodHoldingGainLossArgs,
): (contribution: ExecutionResidualContribution) => void {
  return (contribution) => {
    args.onExecutionResidual?.(contribution);
    accumulateGainLossContribution({
      byKey: args.gainsLossesContributionByKey,
      sourceKind: "HOLDING",
      accountId: contribution.accountId,
      accountName: contribution.accountName,
      originatingAccountIds: contribution.originatingAccountIds,
      unit: contribution.unit,
      currency: contribution.currency,
      cryptocurrency: contribution.cryptocurrency,
      symbol: contribution.symbol,
      tradeCurrency: contribution.tradeCurrency,
      realizedGainLoss: contribution.realizedGainLoss,
      unrealizedGainLoss: toMoney(0),
    });
  };
}

function toTransferClearingHoldingBooking(
  transferClearingHoldingAccountId: string,
  booking: TransferClearingUnitBucket["bookings"][number],
): HoldingTransactionBooking {
  return {
    id: booking.id,
    accountId: transferClearingHoldingAccountId,
    date: booking.date,
    value: toMoney(booking.value).neg(),
    unit: booking.unit,
    currency: booking.currency,
    cryptocurrency: booking.cryptocurrency,
    symbol: booking.symbol,
    tradeCurrency: booking.tradeCurrency,
    accountType: AccountType.BALANCE,
    equityAccountSubtype: null,
  };
}

function observePricedMovements(
  { movements, holdingTransactions }: PeriodHoldingGainLossArgs,
  state: HoldingGainLossWorkingState,
  pending: Map<string, string>,
) {
  if (!movements) return;
  const { pricedMovements } = movements;
  function add(id: string, amount: Money) {
    pricedMovements.set(id, moneyAdd(pricedMovements.get(id) ?? 0, amount));
  }
  // The balance side of a statement adjustment still participates in FIFO.
  // Exclude it before recording either the amount or evidence of a movement.
  const adjustments = new Set<string>();
  for (const { bookings } of holdingTransactions) {
    if (bookings.some(isExplicitGainLossBooking))
      for (const booking of bookings) adjustments.add(booking.id);
  }
  // Pending transactions only replay under the virtual account. Project the
  // posted leg against a private FIFO copy, including any intervening trades.
  // Never drain the canonical lots or infer an unposted counterpart.
  const projected = new Map<
    string,
    { lots: HoldingLot[]; openingCost?: Money }
  >();
  for (const owner of new Set(pending.values())) {
    const source = state.stateByHoldingAccountId.get(owner);
    if (source && !source.skipped)
      projected.set(owner, {
        lots: source.lots.map((lot) => ({ ...lot })),
        openingCost: source.lots[0]?.unitCostInReference,
      });
  }
  for (const [id, account] of state.stateByHoldingAccountId) {
    account.onPricedMovement = (bookingId, amount, lot) => {
      const inventory = projected.get(id);
      if (inventory)
        applyNonRealizingExecutionToLots({
          state: inventory,
          bookingId,
          ...lot,
        });
      if (!adjustments.has(bookingId)) add(id, amount);
      const owner = pending.get(bookingId);
      if (!owner) return;
      const source = projected.get(owner);
      if (!source) return;
      pending.delete(bookingId);
      const quantity = lot.quantity.neg();
      applyNonRealizingExecutionToLots({
        state: {
          lots: source.lots,
          onPricedMovement: (_, value) => add(owner, value),
        },
        bookingId,
        quantity,
        unitCostInReference:
          quantity.gt(0) && source.openingCost
            ? source.openingCost
            : lot.unitCostInReference,
        acquisitionSortKey: lot.acquisitionSortKey,
      });
    };
  }
}

async function computeTrackedPeriodHoldings(
  args: PeriodHoldingGainLossArgs,
  trackedHoldingAccounts: HoldingRateConvertibleAccount[],
) {
  const initialHoldingBalanceByAccountId =
    buildInitialPeriodHoldingBalances(args);
  const { onSkippedItem, onAccountOpenLotValuation, record } =
    trackHoldingValuations(args);
  const holdingGainLossState = await initializeHoldingGainLossState({
    onSkippedItem,
    holdingAccounts: trackedHoldingAccounts,
    initialBalanceByAccountId: initialHoldingBalanceByAccountId,
    initialRateDate: args.initialHoldingDate,
    resolveRate: args.resolveRate,
  });

  await applyHoldingTransactionsToGainLossState({
    state: holdingGainLossState,
    onSkippedItem,
    transactions: args.holdingTransactions.map((transaction) => ({
      bookings: transaction.bookings,
    })),
    periodStart: args.periodStart,
    periodEndExclusive: args.periodEndExclusive,
    convertBookingToReference: ({ id: _id, ...booking }) =>
      args.convertBookingToReference(booking),
  });

  const pending = await applyTransferClearingTransactions(
    args,
    holdingGainLossState,
    onSkippedItem,
  );
  observePricedMovements(args, holdingGainLossState, pending);
  const result = await finalizeHoldingGainLossState({
    onSkippedItem,
    onAccountOpenLotValuation,
    state: holdingGainLossState,
    periodEnd: args.periodEnd,
    resolveRate: args.resolveRate,
    onAccountGainLoss: createPeriodHoldingContribution(args),
  });
  record(holdingGainLossState);
  // Unpriced clearing bookings never emitted a movement. Their owners are
  // incomplete for allocation only, independent of the actual gain result.
  for (const owner of pending.values())
    args.movements?.missingMovements.add(owner);
  return result;
}

function trackHoldingValuations(args: PeriodHoldingGainLossArgs) {
  const missingBasis = new Set<string>();
  const missingClosing = new Set<string>();
  const valuedClosing = new Set<string>();
  function onSkippedItem({ accountId, reason }: HoldingSkippedItem) {
    if (reason === "missingPeriodEndRate") missingClosing.add(accountId);
    else missingBasis.add(accountId);
  }
  function record(holdingGainLossState: HoldingGainLossWorkingState) {
    if (!args.onGainActivity) return;
    for (const {
      account: { id, ...unit },
      hasMatchedLot,
      discardedExecution,
    } of holdingGainLossState.stateByHoldingAccountId.values()) {
      const source = {
        ...unit,
        sourceKind: "HOLDING" as const,
        accountId: id,
        accountName: args.assetLiabilityAccountNameById.get(id) ?? id,
      };
      // Missing basis affects both components. A missing closing quote only
      // affects open lots, never gains already realized during the period.
      if (discardedExecution || missingBasis.has(id))
        args.onGainActivity(source, false);
      if (discardedExecution || missingBasis.has(id) || missingClosing.has(id))
        args.onGainActivity(source, false, "unrealizedGainLoss");
      if (valuedClosing.has(id))
        args.onGainActivity(source, true, "unrealizedGainLoss");
      if (hasMatchedLot) args.onGainActivity(source, true);
    }
  }
  return {
    onSkippedItem,
    record,
    onAccountOpenLotValuation: args.onGainActivity
      ? ({ accountId }: { accountId: string }) => valuedClosing.add(accountId)
      : undefined,
  };
}
