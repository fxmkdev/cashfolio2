import {
  moneyAbs,
  MoneyDecimal,
  moneyDivide,
  moneyIsFinite,
  moneyMultiply,
  moneySubtract,
  toMoney,
  type Money,
} from "../../shared/money";
import { toLotAcquisitionSortKey, markDiscardedExecution } from "./common";
import { isNearZero, QUANTITY_EPSILON } from "./quantity-policy";
import type {
  HoldingBookingConverter,
  HoldingAccountState,
  HoldingGainLossWorkingState,
  HoldingLot,
  HoldingTransactionBooking,
} from "./types";
import { toHoldingUnitIdentifier } from "./unit-identity";

function insertLotByAcquisitionOrder(args: {
  lots: HoldingLot[];
  lot: HoldingLot;
}) {
  const insertIndex = args.lots.findIndex(
    (existingLot) =>
      existingLot.acquisitionSortKey > args.lot.acquisitionSortKey,
  );

  if (insertIndex === -1) {
    args.lots.push(args.lot);
    return;
  }

  args.lots.splice(insertIndex, 0, args.lot);
}

export function applyNonRealizingExecutionToLots(args: {
  state: Pick<HoldingAccountState, "lots" | "onPricedMovement">;
  bookingId: string;
  quantity: Money;
  unitCostInReference: Money;
  acquisitionSortKey: string;
}) {
  let remainingQuantity = args.quantity;
  const { lots, onPricedMovement } = args.state;

  while (
    !isNearZero(remainingQuantity) &&
    lots.length > 0 &&
    toMoney(remainingQuantity).comparedTo(0) !==
      toMoney(lots[0]!.quantity).comparedTo(0)
  ) {
    const lot = lots[0]!;
    const closeQuantity = MoneyDecimal.min(
      moneyAbs(remainingQuantity),
      moneyAbs(lot.quantity),
    );
    lot.quantity = moneySubtract(
      lot.quantity,
      moneyMultiply(toMoney(lot.quantity).comparedTo(0), closeQuantity),
    );
    const signedClose = moneyMultiply(
      toMoney(remainingQuantity).comparedTo(0),
      closeQuantity,
    );
    // A non-realizing carry removes the old lot's basis, even if today's
    // quote differs. Only a newly opened remainder uses the incoming cost.
    onPricedMovement?.(
      args.bookingId,
      moneyMultiply(signedClose, lot.unitCostInReference),
      { ...lot, quantity: signedClose },
    );
    remainingQuantity = moneySubtract(remainingQuantity, signedClose);

    if (isNearZero(lot.quantity)) {
      lots.shift();
    }
  }

  if (isNearZero(remainingQuantity)) {
    return;
  }

  onPricedMovement?.(
    args.bookingId,
    moneyMultiply(remainingQuantity, args.unitCostInReference),
    {
      quantity: remainingQuantity,
      unitCostInReference: args.unitCostInReference,
      acquisitionSortKey: args.acquisitionSortKey,
    },
  );
  insertLotByAcquisitionOrder({
    lots,
    lot: {
      quantity: remainingQuantity,
      unitCostInReference: args.unitCostInReference,
      acquisitionSortKey: args.acquisitionSortKey,
    },
  });
}

export function isMixedPeriodSameUnitHoldingTransfer(args: {
  allNonExplicitAreHolding: boolean;
  allNonExplicitInPeriod: boolean;
  nonExplicitUnitIdentifiers: Set<string | null>;
}): boolean {
  return (
    args.allNonExplicitAreHolding &&
    !args.allNonExplicitInPeriod &&
    args.nonExplicitUnitIdentifiers.size === 1 &&
    !args.nonExplicitUnitIdentifiers.has(null)
  );
}

function toSortedBookings(
  bookings: HoldingTransactionBooking[],
): HoldingTransactionBooking[] {
  return [...bookings].sort((left, right) => {
    const dateDiff = left.date.getTime() - right.date.getTime();
    if (dateDiff !== 0) {
      return dateDiff;
    }
    return left.id.localeCompare(right.id, "en");
  });
}

function hasOpeningAcquisitionSortKey(acquisitionSortKey: string): boolean {
  return acquisitionSortKey.includes("::opening:");
}

function resolveOpeningUnitCostInReference(args: {
  state: HoldingGainLossWorkingState;
  unitIdentifier: string | null;
}): Money | null {
  if (!args.unitIdentifier) {
    return null;
  }

  for (const accountState of args.state.stateByHoldingAccountId.values()) {
    const accountUnitIdentifier = toHoldingUnitIdentifier({
      unit: accountState.account.unit,
      currency: accountState.account.currency,
      cryptocurrency: accountState.account.cryptocurrency,
      symbol: accountState.account.symbol,
      tradeCurrency: accountState.account.tradeCurrency,
    });

    if (accountUnitIdentifier !== args.unitIdentifier) {
      continue;
    }

    const openingLot = accountState.lots.find(
      (lot) =>
        hasOpeningAcquisitionSortKey(lot.acquisitionSortKey) &&
        !isNearZero(lot.quantity),
    );
    if (openingLot) {
      return openingLot.unitCostInReference;
    }
  }

  return null;
}

type MixedPeriodTransferArgs = {
  state: HoldingGainLossWorkingState;
  inPeriodHoldingBookings: HoldingTransactionBooking[];
  allNonExplicitAreHolding: boolean;
  allNonExplicitInPeriod: boolean;
  nonExplicitUnitIdentifiers: Set<string | null>;
  convertBookingToReference: HoldingBookingConverter;
  onSkippedItem?: (item: {
    accountId: string;
    bookingId: string;
    bookingDescription?: string | null;
    transactionDescription?: string | null;
    transactionId: string | null;
    reason: "missingConversion" | "invalidExecutionPrice";
    date: Date;
  }) => void;
};

/** Value a carry group once, then replay its dated legs without realizing G/L. */
export async function prepareMixedPeriodSameUnitHoldingTransfer(
  args: MixedPeriodTransferArgs,
) {
  if (
    !isMixedPeriodSameUnitHoldingTransfer({
      allNonExplicitAreHolding: args.allNonExplicitAreHolding,
      allNonExplicitInPeriod: args.allNonExplicitInPeriod,
      nonExplicitUnitIdentifiers: args.nonExplicitUnitIdentifiers,
    })
  ) {
    return null;
  }

  const convertedByBookingId = await convertMixedPeriodCarry(args);
  if (!convertedByBookingId) return null;
  const unitIdentifier =
    args.nonExplicitUnitIdentifiers.size === 1
      ? ([...args.nonExplicitUnitIdentifiers][0] ?? null)
      : null;
  const openingUnitCostInReference = resolveOpeningUnitCostInReference({
    state: args.state,
    unitIdentifier,
  });

  return (bookings: HoldingTransactionBooking[]) =>
    applyMixedPeriodCarry(
      args,
      bookings,
      convertedByBookingId,
      openingUnitCostInReference,
    );
}

async function convertMixedPeriodCarry(args: MixedPeriodTransferArgs) {
  const convertedByBookingId = new Map<string, Money | null>();
  const convertedValues = await Promise.all(
    args.inPeriodHoldingBookings.map((booking) =>
      args.convertBookingToReference({
        id: booking.id,
        value: booking.value,
        unit: booking.unit,
        currency: booking.currency,
        cryptocurrency: booking.cryptocurrency,
        symbol: booking.symbol,
        tradeCurrency: booking.tradeCurrency,
        date: booking.date,
      }),
    ),
  );

  let hasMissingConversion = false;
  for (let index = 0; index < args.inPeriodHoldingBookings.length; index += 1) {
    const booking = args.inPeriodHoldingBookings[index]!;
    const convertedValue = convertedValues[index];
    convertedByBookingId.set(booking.id, convertedValue);

    if (convertedValue == null) {
      hasMissingConversion = true;
      args.state.skippedCount += 1;
      args.onSkippedItem?.({
        accountId: booking.accountId,
        bookingId: booking.id,
        bookingDescription: booking.description,
        transactionDescription: booking.transactionDescription,
        transactionId: booking.transactionId ?? null,
        reason: "missingConversion",
        date: booking.date,
      });
    } else {
      args.state.convertedCount += 1;
    }
  }

  if (hasMissingConversion) {
    markDiscardedExecution(args.state, args.inPeriodHoldingBookings);
    return null;
  }

  return convertedByBookingId;
}

function applyMixedPeriodCarry(
  args: MixedPeriodTransferArgs,
  bookings: HoldingTransactionBooking[],
  convertedByBookingId: Map<string, Money | null>,
  openingUnitCostInReference: Money | null,
) {
  for (const booking of toSortedBookings(bookings)) {
    if (moneyAbs(booking.value).comparedTo(QUANTITY_EPSILON) <= 0) {
      continue;
    }

    const convertedValue = convertedByBookingId.get(booking.id);
    if (convertedValue == null) {
      continue;
    }

    const executionUnitPriceInReference = moneyDivide(
      convertedValue,
      booking.value,
    );
    if (!moneyIsFinite(executionUnitPriceInReference)) {
      args.state.skippedCount += 1;
      args.onSkippedItem?.({
        accountId: booking.accountId,
        bookingId: booking.id,
        bookingDescription: booking.description,
        transactionDescription: booking.transactionDescription,
        transactionId: booking.transactionId ?? null,
        reason: "invalidExecutionPrice",
        date: booking.date,
      });
      continue;
    }

    const accountState = args.state.stateByHoldingAccountId.get(
      booking.accountId,
    );
    if (!accountState || accountState.skipped) {
      continue;
    }

    const lotMovementUnitCostInReference =
      toMoney(booking.value).comparedTo(QUANTITY_EPSILON) > 0 &&
      openingUnitCostInReference != null
        ? openingUnitCostInReference
        : executionUnitPriceInReference;

    applyNonRealizingExecutionToLots({
      state: accountState,
      bookingId: booking.id,
      quantity: booking.value,
      unitCostInReference: lotMovementUnitCostInReference,
      acquisitionSortKey: toLotAcquisitionSortKey({
        date: booking.date,
        bookingId: booking.id,
      }),
    });
  }
}
