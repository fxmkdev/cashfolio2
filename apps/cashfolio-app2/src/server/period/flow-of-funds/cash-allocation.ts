import { moneySum, toMoney, type Money } from "../../../shared/money";
import type { PeriodBaseAssetLiabilityAccount } from "../base-data/period-base-data-types";
import type { CashActivity } from "../overview/period-cash-flow";
import type { CashBooking, ConvertCash } from "./cash-transfers";
import type { Collect } from "./contributions";
import { addSource, row, type ScopeState } from "./hierarchy";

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
async function attributeSettlement(
  args: CashArgs,
  activity: CashActivity,
  leg: CashBooking,
  amount: Money,
) {
  const { counterparts, transaction } = activity;
  const weights = await Promise.all(
    counterparts.map((b) =>
      counterparts.length === 1
        ? amount
        : args.convert({ ...b, date: leg.date }).then((v) => v?.neg() ?? null),
    ),
  );
  if (!weights.length || weights.some((v) => v === null)) {
    args.scope.partial = true;
    return;
  }
  const values = weights as Money[];
  const total = moneySum(values);
  const exact = !total.isZero() && total.isNegative() === amount.isNegative();
  const denominator = exact ? total : moneySum(values.map((v) => v.abs()));
  if (denominator.isZero()) {
    args.scope.partial = true;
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

export async function allocateCash(args: CashArgs) {
  const { scope, start, end, convert } = args;
  const during = (date: Date) => date >= start && date < end;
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
  const post = async (
    leg: CashBooking,
    internalValue?: Money,
    adjustment = false,
  ) => {
    const a = row(scope.allocation, leg.account, "ledger");
    const position = positions.getOrInsertComputed(leg.account.id, () => ({
      quantity: args.openingRaw.get(leg.account.id) ?? toMoney(0),
      basis: a.opening,
      unit: leg,
      missing: false,
    }));
    position.quantity = position.quantity.plus(leg.value);
    const market = await convert(leg);
    if (market == null) {
      scope.partial = true;
      position.missing = true;
      return;
    }
    position.basis = position.basis.plus(market);
    const movement = adjustment ? toMoney(0) : (internalValue ?? market);
    a.movement = a.movement.plus(movement);
    a.valuation = a.valuation.plus(market.minus(movement));
  };
  for (const activity of args.activities) {
    const { transaction } = activity;
    scope.estimated ||= activity.estimated;
    for (const { leg, amount } of activity.settlements) {
      await post(leg);
      await attributeSettlement(args, activity, leg, amount);
    }
    for (const leg of activity.adjustments) {
      if (!during(leg.date)) continue;
      await post(leg, undefined, true);
      const amount = await convert(leg);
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
    for (const { first, second } of activity.transfers) {
      const pendingAtStart = first.date < start && second.date >= start;
      const pendingAtEnd = first.date < end && second.date >= end;
      if (!pendingAtStart && !pendingAtEnd && !during(first.date)) continue;
      const clearing = {
        id: "cash-transit:" + first.currency,
        name: first.currency ?? "Unknown Unit",
        groupId: cashClearingGroup.id,
      };
      const value = async (date: Date) => {
        const v = await convert({ ...first, date });
        if (v === null) scope.partial = true;
        return v?.neg() ?? null;
      };
      const opening = pendingAtStart
        ? await value(args.openingDate)
        : toMoney(0);
      const closing = pendingAtEnd ? await value(args.closingDate) : toMoney(0);
      const sent = during(first.date) ? await value(first.date) : toMoney(0);
      const received = during(second.date)
        ? await value(second.date)
        : toMoney(0);
      if (during(first.date)) await post(first);
      if (during(second.date) && received) await post(second, received);
      if (!pendingAtStart && !pendingAtEnd) {
        // FX on the clearing position between two postings in this period.
        if (sent && received) {
          const a = row(scope.allocation, second.account, "ledger");
          a.movement = a.movement.plus(sent).minus(received);
          a.valuation = a.valuation.plus(received).minus(sent);
        }
        continue;
      }
      const a = row(scope.allocation, clearing, "clearing");
      if (opening) a.opening = a.opening.plus(opening);
      if (closing) a.closing = a.closing.plus(closing);
      if (sent && received) {
        const movement = sent.minus(received);
        a.movement = a.movement.plus(movement);
        if (opening && closing)
          a.valuation = a.valuation.plus(
            closing.minus(opening).minus(movement),
          );
        args.collect?.({
          scope: "cash",
          kind: "clearing",
          accountId: clearing.id,
          date: during(second.date) ? second.date : first.date,
          description: transaction.description,
          transactionId: transaction.id,
          amount: movement.isZero() ? (closing ?? toMoney(0)) : movement,
        });
      }
    }
  }
  for (const [id, e] of scope.allocation) {
    const a = e.amounts;
    const p = positions.get(id);
    if (p && !p.missing) {
      const endValue = p.quantity.isZero()
        ? toMoney(0)
        : await convert({
            ...p.unit,
            value: p.quantity,
            date: args.closingDate,
          });
      if (endValue === null) scope.partial = true;
      else a.valuation = a.valuation.plus(endValue.minus(p.basis));
    }
    a.change = a.movement.plus(a.valuation);
  }
}
