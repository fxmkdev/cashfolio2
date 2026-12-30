import {
  AccountType,
  Unit,
  EquityAccountSubtype,
} from "../../../.prisma-client/enums";
import { moneySum, type Money } from "../../../shared/money";
import { decomposeHoldingTransaction } from "../../holdings/transaction-decomposition";
import type { PeriodBaseCashFlowTransaction } from "../base-data/period-base-data-types";

export type CashBooking = Omit<
  PeriodBaseCashFlowTransaction["bookings"][number],
  "id"
> & { id?: string };
export type CashTransaction = {
  id: string;
  description?: string | null;
  bookings: CashBooking[];
};
export type ConvertCash = (booking: CashBooking) => Promise<Money | null>;
export type Transfer = {
  first: CashBooking;
  second: CashBooking;
  estimated?: boolean;
};
export type CashParts = {
  transfers: Transfer[];
  external: (CashBooking & { counterpart?: CashBooking })[];
  counterparts: CashBooking[];
  adjustments: CashBooking[];
  unpriced: (CashBooking & {
    counterpart?: CashBooking;
    allocationOnly?: boolean;
  })[];
  estimated: boolean;
};

export function isCash(leg: CashBooking) {
  return leg.account.type === AccountType.BALANCE && leg.account.isCashAccount;
}

function ordered(first: CashBooking, second: CashBooking): Transfer {
  return first.date <= second.date
    ? { first, second }
    : { first: second, second: first };
}

// Match native quantities before looking up rates. In particular a transfer with
// a fee must not become two gross cash flows when its dates straddle a month.
export async function splitCash(
  transaction: CashTransaction,
  convert: ConvertCash,
): Promise<CashParts> {
  const cash = transaction.bookings
    .filter(isCash)
    .map((b, i) => ({ ...b, id: b.id ?? String(i) }));
  const counterparts = transaction.bookings.filter((b) => !isCash(b));
  const parts: CashParts = {
    transfers: [],
    external: [],
    counterparts,
    adjustments: [],
    unpriced: [],
    estimated: false,
  };
  if (
    counterparts.some(
      (b) =>
        b.account.equityAccountSubtype ===
        EquityAccountSubtype.OPENING_BALANCES,
    )
  )
    return parts;
  if (
    counterparts.some(
      (b) => b.account.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS,
    )
  ) {
    parts.adjustments = cash;
    return parts;
  }
  if (!cash.some((b) => b.value.gt(0)) || !cash.some((b) => b.value.lt(0))) {
    parts.external = cash;
    return parts;
  }
  const residual = matchNative(cash, parts);
  return matchExchange(residual, parts, convert);
}

type Identified = CashBooking & { id: string };
function matchNative(cash: Identified[], parts: CashParts) {
  const original = new Map(cash.map((b) => [b.id, b]));
  const decomposition = decomposeHoldingTransaction(
    cash.map((b) => ({
      ...b,
      accountId: b.account.id,
      accountType: b.account.type,
      equityAccountSubtype: null,
    })),
    new Set(cash.map((b) => b.account.id)),
  );
  for (const group of decomposition.transfers) {
    for (const b of group) {
      if (b.value.gte(0)) continue;
      for (const peer of b.transferPeers ?? []) {
        parts.transfers.push(
          ordered(
            { ...original.get(b.id)!, value: peer.quantity.neg() },
            { ...original.get(peer.bookingId)!, value: peer.quantity },
          ),
        );
      }
    }
  }
  return decomposition.residualBookings.map((b) => ({
    ...original.get(b.id)!,
    value: b.value,
  }));
}

async function matchExchange(
  residual: Identified[],
  parts: CashParts,
  convert: ConvertCash,
) {
  const { counterparts } = parts;
  if (
    !residual.some((b) => b.value.gt(0)) ||
    !residual.some((b) => b.value.lt(0))
  ) {
    parts.external = residual;
    return parts;
  }
  const internal = !counterparts.length || reserveCommissions(residual, parts);
  // A separate payment can settle a fee in full. Only the remaining
  // quantities participate in exchange matching and transfer clearing.
  const incoming = residual.filter((b) => b.value.gt(0));
  const outgoing = residual.filter((b) => b.value.lt(0));
  if (!incoming.length && !outgoing.length) return parts;
  if (internal && incoming.length === 1 && outgoing.length === 1) {
    parts.transfers.push(ordered(outgoing[0]!, incoming[0]!));
    return parts;
  }
  const matched = await estimateExchange(
    parts,
    convert,
    incoming,
    outgoing,
    internal ? [] : counterparts,
  );
  if (matched) return matched;
  // Once fees have been reserved, an unpriced exchange only affects the
  // allocation. The external fee still has its own settlement and quote.
  parts.unpriced = residual
    .filter((leg) => !leg.value.isZero())
    .map((leg) => ({ ...leg, allocationOnly: internal }));
  return parts;
}

// A fee can be charged on each side of an exchange. Resolve every currency
// before changing the postings so ambiguous transactions still use the full
// original quantities for proportional attribution.
function reserveCommissions(residual: Identified[], parts: CashParts) {
  const settlements = new Map<
    Identified,
    { exchanged: Money; fees: CashBooking[] }
  >();
  const byCurrency = Map.groupBy(parts.counterparts, (b) => b.currency);
  for (const [currency, fees] of byCurrency) {
    if (!currency || fees.some((b) => b.unit !== Unit.CURRENCY)) return false;
    const matches = residual.filter(
      (leg) => leg.unit === Unit.CURRENCY && leg.currency === currency,
    );
    if (matches.length !== 1) return false;
    const leg = matches[0]!;
    const exchanged = leg.value.plus(moneySum(fees.map((b) => b.value)));
    if (
      !exchanged.isZero() &&
      exchanged.isNegative() !== leg.value.isNegative()
    )
      return false;
    settlements.set(leg, { exchanged, fees });
  }
  // If only one side would remain, the currency match cannot explain
  // the transaction. Keep all original legs for proportional attribution.
  const remaining = residual.map(
    (leg) => settlements.get(leg)?.exchanged ?? leg.value,
  );
  if (remaining.some((v) => v.gt(0)) !== remaining.some((v) => v.lt(0)))
    return false;
  for (const [leg, { exchanged, fees }] of settlements) {
    leg.value = exchanged;
    for (const counterpart of fees) {
      parts.external.push({
        ...leg,
        value: counterpart.value.neg(),
        counterpart,
      });
    }
  }
  return true;
}

async function estimateExchange(
  parts: CashParts,
  convert: ConvertCash,
  incoming: Identified[],
  outgoing: Identified[],
  unmatched: CashBooking[],
) {
  const residual = [...incoming, ...outgoing];
  const date = residual.reduce(
    (d, b) => (b.date < d ? b.date : d),
    residual[0]!.date,
  );
  // After reserving the settlement, only relative weights within each side
  // matter. A single currency needs no quote to split its own quantities.
  function weightsForSide(legs: Identified[]) {
    const native =
      !unmatched.length &&
      (legs.length === 1 ||
        legs.every(
          (b) =>
            b.unit === Unit.CURRENCY &&
            b.currency &&
            b.currency === legs[0]!.currency,
        ));
    return legs.map((b) => (native ? b.value : convert({ ...b, date })));
  }
  const values = await Promise.all([
    ...weightsForSide(incoming),
    ...weightsForSide(outgoing),
    ...unmatched.map((b) => convert({ ...b, date })),
  ]);
  if (values.some((v) => v == null)) return null;
  const weights = new Map(residual.map((b, i) => [b.id, values[i]!.abs()]));
  const outside = moneySum(values.slice(residual.length) as Money[]);
  const total = (legs: typeof residual) =>
    moneySum(legs.map((b) => weights.get(b.id)!));
  const paid = total(outgoing),
    received = total(incoming);
  if (paid.isZero() || received.isZero()) return null;
  parts.estimated = unmatched.length > 0;
  if (!outside.isZero()) {
    const reserve = outside.gt(0) ? outgoing : incoming;
    if (outside.abs().gte(total(reserve))) {
      // No capacity remains for a paired exchange. Both sides must still
      // contribute their actual dated postings instead of dropping a leg.
      parts.external = residual;
      return parts;
    }
    const ratio = outside.abs().div(total(reserve));
    for (const b of reserve) {
      const value = b.value.times(ratio);
      if (!value.isZero()) parts.external.push({ ...b, value });
      b.value = b.value.minus(value);
    }
  }
  pairExchange(parts, incoming, outgoing, weights, paid, received);
  return parts;
}

function pairExchange(
  parts: CashParts,
  incoming: Identified[],
  outgoing: Identified[],
  weights: Map<string, Money>,
  paid: Money,
  received: Money,
) {
  for (const from of outgoing) {
    for (const to of incoming) {
      if (from.value.isZero() || to.value.isZero()) continue;
      parts.transfers.push({
        estimated: true,
        ...ordered(
          {
            ...from,
            value: from.value.times(weights.get(to.id)!).div(received),
          },
          { ...to, value: to.value.times(weights.get(from.id)!).div(paid) },
        ),
      });
    }
  }
}
