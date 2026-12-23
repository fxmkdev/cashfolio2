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
export type Transfer = { first: CashBooking; second: CashBooking };
export type CashParts = {
  transfers: Transfer[];
  external: CashBooking[];
  counterparts: CashBooking[];
  adjustments: CashBooking[];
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
): Promise<CashParts | null> {
  const cash = transaction.bookings
    .filter(isCash)
    .map((b, i) => ({ ...b, id: b.id ?? String(i) }));
  const counterparts = transaction.bookings.filter((b) => !isCash(b));
  const parts: CashParts = {
    transfers: [],
    external: [],
    counterparts,
    adjustments: [],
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
  const incoming = residual.filter((b) => b.value.gt(0));
  const outgoing = residual.filter((b) => b.value.lt(0));
  if (!incoming.length || !outgoing.length) {
    parts.external = residual;
    return parts;
  }
  // An exchange is an internal transfer even when the two market values
  // differ. Reserve the external leg (e.g. commission) before matching it.
  if (!counterparts.length && incoming.length === 1 && outgoing.length === 1) {
    parts.transfers.push(ordered(outgoing[0]!, incoming[0]!));
    return parts;
  }
  // A commission can be charged to the sender or withheld from the
  // proceeds. Its currency identifies the posting that settled it.
  if (residual.length === 2 && counterparts.length === 1) {
    const fee = counterparts[0]!;
    const settlement = residual.find(
      (leg) =>
        fee.unit === Unit.CURRENCY &&
        fee.currency &&
        leg.unit === Unit.CURRENCY &&
        leg.currency === fee.currency,
    );
    if (settlement) {
      const exchanged = settlement.value.plus(fee.value);
      if (
        !exchanged.isZero() &&
        exchanged.isNegative() === settlement.value.isNegative()
      ) {
        parts.external.push({ ...settlement, value: fee.value.neg() });
        settlement.value = exchanged;
        parts.transfers.push(ordered(outgoing[0]!, incoming[0]!));
        return parts;
      }
    }
  }
  parts.estimated = true;
  return estimateExchange(residual, parts, convert, incoming, outgoing);
}

async function estimateExchange(
  residual: Identified[],
  parts: CashParts,
  convert: ConvertCash,
  incoming: Identified[],
  outgoing: Identified[],
) {
  const { counterparts } = parts;
  const date = residual.reduce(
    (d, b) => (b.date < d ? b.date : d),
    residual[0]!.date,
  );
  const values = await Promise.all(
    [...residual, ...counterparts].map((b) => convert({ ...b, date })),
  );
  if (values.some((v) => v == null)) return null;
  const weights = new Map(residual.map((b, i) => [b.id, values[i]!.abs()]));
  const outside = moneySum(values.slice(residual.length) as Money[]);
  const total = (legs: typeof residual) =>
    moneySum(legs.map((b) => weights.get(b.id)!));
  const paid = total(outgoing),
    received = total(incoming);
  if (paid.isZero() || received.isZero()) return null;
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
  for (const from of outgoing) {
    for (const to of incoming) {
      if (from.value.isZero() || to.value.isZero()) continue;
      parts.transfers.push(
        ordered(
          {
            ...from,
            value: from.value.times(weights.get(to.id)!).div(received),
          },
          { ...to, value: to.value.times(weights.get(from.id)!).div(paid) },
        ),
      );
    }
  }
  return parts;
}
