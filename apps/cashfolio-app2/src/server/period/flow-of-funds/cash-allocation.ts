import { combine } from "./allocation-status";
import { moneySum, toMoney, type Money } from "../../../shared/money";
import { CASH_TRANSIT_ACCOUNT_PREFIX } from "../../../shared/reporting/flow-of-funds";
import type { PeriodBaseAssetLiabilityAccount } from "../base-data/period-base-data-types";
import type { CashActivity } from "../overview/period-cash-flow";
import type { CashBooking, ConvertCash, Transfer } from "./cash-transfers";
import type { Collect } from "./contributions";
import {
  addSource,
  skipSource,
  recordAllocation,
  row,
  type ScopeState,
} from "./hierarchy";

type CashArgs = {
  accounts: PeriodBaseAssetLiabilityAccount[];
  incomplete: Set<string>;
  scope: ScopeState;
  activities: CashActivity[];
  convert: ConvertCash;
  start: Date;
  end: Date;
  openingDate: Date;
  closingDate: Date;
  openingRaw: Map<string, Money>;
  collect?: Collect;
};
function skipSettlement(
  scope: ScopeState,
  counterparts: CashBooking[],
  amount: Money,
) {
  if (!scope.trackMissing) return;
  if (!counterparts.length) skipSource(scope, amount);
  // A failed weight invalidates the entire split. Each counterpart carries
  // the opposite sign of its gross source, even for a net deposit.
  for (const b of counterparts) {
    skipSource(
      scope,
      counterparts.length === 1 ? amount : b.value.neg(),
      b.account,
    );
  }
}

async function attributeSettlement(
  args: CashArgs,
  activity: CashActivity,
  { leg, amount, counterpart }: CashActivity["settlements"][number],
) {
  const { transaction } = activity;
  const counterparts = counterpart ? [counterpart] : activity.counterparts;
  const weights = await Promise.all(
    counterparts.map((b) =>
      counterparts.length === 1
        ? amount
        : args.convert({ ...b, date: leg.date }).then((v) => v?.neg() ?? null),
    ),
  );
  if (!weights.length || weights.some((v) => v === null)) {
    args.scope.partial = true;
    skipSettlement(args.scope, counterparts, amount);
    return;
  }
  const values = weights as Money[];
  const total = moneySum(values);
  const exact = !total.isZero() && total.isNegative() === amount.isNegative();
  const denominator = exact ? total : moneySum(values.map((v) => v.abs()));
  if (denominator.isZero()) {
    args.scope.partial = true;
    skipSettlement(args.scope, counterparts, amount);
    return;
  }
  const estimated =
    activity.estimated ||
    !exact ||
    (counterparts.length > 1 &&
      (activity.external.length > 1 || !total.eq(amount)));
  args.scope.estimated ||= estimated;
  for (const [i, b] of counterparts.entries()) {
    const value = amount
      .times(exact ? values[i]! : values[i]!.abs())
      .div(denominator);
    addSource(args.scope, b.account, value);
    args.collect?.({
      scope: "cash",
      kind: "source",
      accountId: b.account.id,
      transactionId: transaction.id,
      description: transaction.description,
      date: leg.date,
      amount: value,
      estimated,
    });
  }
}

export const cashClearingGroup = {
  id: "virtual:cash-clearing",
  name: "Transfer Clearing",
  parentGroupId: null,
};

function cashPositions(args: CashArgs) {
  const { scope } = args;
  // Revalue the opening quantity and every dated posting, independently of
  // reported closing balances. Exchange differences belong to the settling leg.
  const positions = new Map<
    string,
    { unit: CashBooking; quantity: Money; basis: Money; missing: boolean }
  >();
  for (const account of args.accounts) {
    if (!account.isCashAccount || !account.unit) continue;
    const quantity = args.openingRaw.get(account.id) ?? toMoney(0);
    const unit = {
      ...account,
      account,
      unit: account.unit,
      date: args.openingDate,
      value: quantity,
    };
    positions.set(account.id, {
      quantity,
      basis: scope.allocation.get(account.id)!.amounts.opening,
      unit,
      missing: args.incomplete.has(account.id),
    });
  }
  return positions;
}

function cashLedger(args: CashArgs) {
  const { scope, convert } = args;
  const positions = cashPositions(args);
  const post = async (
    leg: CashBooking,
    {
      internalValue,
      settlement,
    }: { internalValue?: Money | null; settlement?: Money | null } = {},
  ) => {
    const a = row(scope.allocation, leg.account, "ledger");
    const position = positions.getOrInsertComputed(leg.account.id, () => ({
      quantity: args.openingRaw.get(leg.account.id) ?? toMoney(0),
      basis: a.opening,
      unit: leg,
      missing: false,
    }));
    position.quantity = position.quantity.plus(leg.value);
    const market = settlement === undefined ? await convert(leg) : settlement;
    // Recorded adjustments affect valuation only, even without a quote.
    if (!internalValue?.isZero() && !leg.value.isZero())
      recordAllocation(
        scope,
        leg.account.id,
        market != null && internalValue !== null,
      );
    if (market == null || internalValue === null) {
      scope.partial = true;
      position.missing = true;
      return;
    }
    position.basis = position.basis.plus(market);
    const movement = internalValue ?? market;
    a.movement = a.movement.plus(movement);
    a.valuation = a.valuation.plus(market.minus(movement));
    if (internalValue !== undefined && !leg.value.isZero())
      recordAllocation(scope, leg.account.id, true, "valuationStatus");
    return market;
  };
  return { positions, post };
}

async function finishAllocation(
  args: CashArgs,
  positions: ReturnType<typeof cashPositions>,
) {
  const { scope, convert } = args;
  for (const [id, e] of scope.allocation) {
    const a = e.amounts;
    const p = positions.get(id);
    if (p?.missing) recordAllocation(scope, id, false, "valuationStatus");
    if (p && !p.missing) {
      const endValue = p.quantity.isZero()
        ? toMoney(0)
        : await convert({
            ...p.unit,
            value: p.quantity,
            date: args.closingDate,
          });
      if (endValue === null) {
        scope.partial = true;
        recordAllocation(scope, id, false, "valuationStatus");
      } else {
        a.valuation = a.valuation.plus(endValue.minus(p.basis));
        if (
          !p.quantity.isZero() ||
          !p.basis.isZero() ||
          !a.opening.isZero() ||
          e.allocationStatus
        )
          recordAllocation(scope, id, true, "valuationStatus");
      }
    }
    a.change = a.movement.plus(a.valuation);
    e.changeStatus = combine(e.allocationStatus, e.valuationStatus);
  }
}

async function allocateTransfer(
  args: CashArgs,
  { first, second, estimated }: Transfer,
  transaction: CashActivity["transaction"],
  post: ReturnType<typeof cashLedger>["post"],
) {
  const { scope, start, end, convert } = args;
  if (second.date < start || first.date >= end) return;
  scope.estimated ||= !!estimated;
  const pendingAtStart = first.date < start;
  const pendingAtEnd = second.date >= end;
  const sent = pendingAtStart
    ? toMoney(0)
    : ((await post(first))?.neg() ?? null);
  if (!pendingAtStart && !pendingAtEnd) {
    // Carry the first leg's actual value through settlement. There is no
    // outstanding quantity to price in the sending currency on that date.
    await post(second, { internalValue: sent });
    return;
  }
  const clearing = {
    id: CASH_TRANSIT_ACCOUNT_PREFIX + first.currency,
    name: first.currency ?? "Unknown Unit",
    groupId: cashClearingGroup.id,
  };
  const value = async (date: Date) => {
    const v = await convert({ ...first, date });
    if (v === null) scope.partial = true;
    return v?.neg() ?? null;
  };
  const opening = pendingAtStart ? await value(args.openingDate) : toMoney(0);
  const closing = pendingAtEnd ? await value(args.closingDate) : toMoney(0);

  const received = pendingAtEnd ? toMoney(0) : await value(second.date);
  if (!pendingAtEnd) await post(second, { internalValue: received });
  const a = row(scope.allocation, clearing, "clearing");
  if (opening) a.opening = a.opening.plus(opening);
  if (closing) a.closing = a.closing.plus(closing);
  if (!pendingAtStart || !pendingAtEnd)
    recordAllocation(scope, clearing.id, sent !== null && received !== null);
  recordAllocation(
    scope,
    clearing.id,
    !!(sent && received && opening && closing),
    "valuationStatus",
  );
  if (sent && received) {
    const movement = sent.minus(received);
    a.movement = a.movement.plus(movement);
    if (opening && closing)
      a.valuation = a.valuation.plus(closing.minus(opening).minus(movement));
    args.collect?.({
      scope: "cash",
      kind: "clearing",
      estimated,
      accountId: clearing.id,
      date: pendingAtEnd ? first.date : second.date,
      description: transaction.description,
      transactionId: transaction.id,
      amount: movement.isZero() ? (closing ?? toMoney(0)) : movement,
    });
  }
}

export async function allocateCash(args: CashArgs) {
  const { scope, start, end } = args;
  const { positions, post } = cashLedger(args);
  for (const activity of args.activities) {
    const { transaction } = activity;
    scope.estimated ||= activity.estimated;
    for (const leg of activity.unpriced) {
      if (leg.date < start || leg.date >= end) continue;
      await post(leg, { settlement: null });
      if (!leg.allocationOnly) {
        if (scope.trackMissing)
          scope.externalMovementStatus = combine(
            scope.externalMovementStatus,
            "unavailable",
          );
        skipSettlement(
          scope,
          leg.counterpart ? [leg.counterpart] : activity.counterparts,
          leg.value,
        );
      }
    }
    for (const settlement of activity.settlements) {
      if (scope.trackMissing)
        scope.externalMovementStatus = combine(
          scope.externalMovementStatus,
          "valued",
        );
      await post(settlement.leg, { settlement: settlement.amount });
      await attributeSettlement(args, activity, settlement);
    }
    for (const leg of activity.adjustments) {
      if (leg.date < start || leg.date >= end) continue;
      const amount = await post(leg, { internalValue: toMoney(0) });
      if (amount)
        args.collect?.({
          scope: "cash",
          kind: "valuation",
          accountId: leg.account.id,
          date: leg.date,
          transactionId: transaction.id,
          description: transaction.description,
          amount,
        });
    }
    for (const transfer of activity.transfers) {
      await allocateTransfer(args, transfer, transaction, post);
    }
  }
  await finishAllocation(args, positions);
}
