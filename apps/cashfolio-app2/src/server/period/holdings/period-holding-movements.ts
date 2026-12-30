import { moneyAdd, moneyMultiply } from "../../../shared/money";
import { isExplicitGainLossBooking } from "../../holdings/common";
import { applyPendingHoldingExecutions } from "../../holdings/executions";
import type {
  HoldingAccountState,
  HoldingGainLossWorkingState,
  HoldingTransaction,
  HoldingTransactionBooking,
} from "../../holdings/types";
import { toHoldingUnitIdentifier } from "../../holdings/unit-identity";
import type { FlowActivity } from "../overview/flow-valuation";

type Movements = Pick<FlowActivity, "pricedMovements" | "missingMovements">;

// A pending posting can change the lots carried through any later transfer
// of that unit. Replay the same priced queue and transfer rules on private
// opening lots. Each transfer pool belongs to just one replay.
function projectUnits(
  state: HoldingGainLossWorkingState,
  pending: ReadonlyMap<string, string>,
): HoldingGainLossWorkingState {
  const units = new Set<string | null>();
  for (const owner of pending.values()) {
    const source = state.stateByHoldingAccountId.get(owner)!;
    units.add(toHoldingUnitIdentifier(source.account));
  }
  const accounts = new Map<string, HoldingAccountState>();
  for (const [id, account] of state.stateByHoldingAccountId) {
    if (!units.has(toHoldingUnitIdentifier(account.account))) continue;
    accounts.set(id, {
      ...account,
      lots: account.lots.map((lot) => ({ ...lot })),
      executionEvents: [...account.executionEvents],
    });
  }
  // Decomposition makes each transfer or carry a single-unit group.
  const included = (group: HoldingTransactionBooking[]) =>
    accounts.has(group[0]!.accountId);
  return {
    ...state,
    stateByHoldingAccountId: accounts,
    holdingTransfers: state.holdingTransfers?.filter(included),
    holdingCarries: state.holdingCarries?.filter(included),
  };
}

function queuePostedLegs(
  state: HoldingGainLossWorkingState,
  projection: HoldingGainLossWorkingState,
  pending: Map<string, string>,
) {
  for (const { executionEvents } of state.stateByHoldingAccountId.values()) {
    for (const event of executionEvents) {
      const owner = pending.get(event.bookingId);
      if (!owner) continue;
      const account = projection.stateByHoldingAccountId.get(owner)!;
      if (account.skipped) continue;
      // Mirror only a priced virtual leg. A debit removes FIFO basis. A
      // credit carries an existing opening cost or uses the posting price.
      const quantity = event.quantity.neg();
      const opening = account.lots[0]?.unitCostInReference;
      account.executionEvents.push({
        ...event,
        nonRealizing: true,
        quantity,
        marketReferenceAmount: event.marketReferenceAmount?.neg() ?? null,
        effectiveReferenceAmount:
          quantity.gt(0) && opening
            ? moneyMultiply(quantity, opening)
            : event.effectiveReferenceAmount.neg(),
      });
      pending.delete(event.bookingId);
    }
  }
}

export async function observePricedMovements(
  state: HoldingGainLossWorkingState,
  transactions: HoldingTransaction[],
  pending: Map<string, string>,
  { pricedMovements, missingMovements }: Movements,
) {
  // Statement adjustments affect FIFO but never contribute to movement.
  const adjustments = new Set<string>();
  for (const { bookings } of transactions) {
    if (bookings.some(isExplicitGainLossBooking))
      for (const booking of bookings) adjustments.add(booking.id);
  }
  const projection = pending.size ? projectUnits(state, pending) : undefined;
  for (const [id, account] of state.stateByHoldingAccountId) {
    // Observe exactly one replay per account, including onward recipients.
    const observed = projection?.stateByHoldingAccountId.get(id) ?? account;
    observed.onPricedMovement = (bookingId, amount) => {
      if (!adjustments.has(bookingId))
        pricedMovements.set(id, moneyAdd(pricedMovements.get(id) ?? 0, amount));
    };
  }
  if (!projection) return;
  queuePostedLegs(state, projection, pending);
  for (const owner of pending.values()) missingMovements.add(owner);
  await applyPendingHoldingExecutions({
    state: projection,
    captureLotMatches: false,
    onSkippedItem: ({ accountId }) => missingMovements.add(accountId),
  });
}
