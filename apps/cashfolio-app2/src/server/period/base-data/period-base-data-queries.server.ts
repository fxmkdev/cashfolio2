import { EquityAccountSubtype } from "../../../.prisma-client/enums";
import { checkResourceBudget } from "../../resource-context.server";
import type { PeriodAccounts } from "./period-base-data-accounts.server";
import type { PeriodBaseData } from "./period-base-data-types";
import type { BookReadClient } from "../../book-read-client";
import { resolveExplicitCounterpartNonEquityAccounts } from "../../accounts/equity/explicit-counterparts.server";
import { loadPeriodCashFlowTransactionsRaw } from "./period-base-data-cash-flow-transactions.server";
import { loadEquityBookings } from "../../accounts/equity/bookings.server";
import { loadHoldingTransactions } from "../../holdings/transaction-inputs.server";
import { loadPeriodExecutionResidualTransactionsRaw } from "./period-base-data-execution-residual-transactions.server";

const COUNTERPART_PAGE_SIZE = 1_000;

async function loadExplicitCounterparts(
  db: BookReadClient,
  accountBookId: string,
  equityBookings: PeriodBaseData["equityBookings"],
) {
  const explicitTransactionIds = Array.from(
    new Set(
      equityBookings
        .filter(
          (booking) =>
            booking.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS,
        )
        .map((booking) => booking.transactionId),
    ),
  );

  const explicitCounterpartByTransactionId = new Map<
    string,
    { id: string; name: string }
  >();
  for (
    let offset = 0;
    offset < explicitTransactionIds.length;
    offset += COUNTERPART_PAGE_SIZE
  ) {
    checkResourceBudget();
    await resolveExplicitCounterpartNonEquityAccounts(
      {
        accountBookId,
        explicitTransactionIds: explicitTransactionIds.slice(
          offset,
          offset + COUNTERPART_PAGE_SIZE,
        ),
        byTransactionId: explicitCounterpartByTransactionId,
      },
      db,
    );
  }

  return Array.from(
    explicitCounterpartByTransactionId,
    ([transactionId, counterpart]) => ({
      transactionId,
      accountId: counterpart.id,
      accountName: counterpart.name,
    }),
  );
}

export async function loadPeriodRangeInputs(
  db: BookReadClient,
  accountBookId: string,
  accounts: PeriodAccounts,
  selections: PeriodBaseData["selection"][],
) {
  if (selections[0].isBeforeAccountBookStart)
    return {
      equityBookings: [],
      explicitCounterparts: [],
      holdingTransactions: [],
      cashFlowTransactions: [],
      executionResidualTransactions: [],
    };
  const queryStart = selections[0].from;
  const queryEndExclusive = selections.at(-1)!.queryEndExclusive;
  const range = { accountBookId, queryStart, queryEndExclusive };
  const { openingBalanceAccountIds } = accounts;
  const [
    equityBookings,
    holdingTransactions,
    cashFlowTransactions,
    executionResidualTransactions,
  ] = await Promise.all([
    loadEquityBookings(
      {
        ...range,
        equityAccountById: accounts.equityAccountById,
        equityAccountIds: accounts.equityAccountIds,
      },
      db,
    ),
    loadHoldingTransactions(
      {
        ...range,
        holdingAccountIds: accounts.holdingAccountIds,
        openingBalanceAccountIds,
      },
      db,
    ),
    loadPeriodCashFlowTransactionsRaw(
      {
        ...range,
        cashAccountIds: accounts.cashAccountIds,
        openingBalanceAccountIds,
      },
      db,
    ),
    loadPeriodExecutionResidualTransactionsRaw(
      {
        accountBookId,
        periodStart: queryStart,
        periodEndExclusive: queryEndExclusive,
        incomeExpenseAccountIds: accounts.incomeExpenseAccountIds,
        excludedAccountIds: accounts.excludedExecutionAccountIds,
      },
      db,
    ),
  ]);
  return {
    equityBookings,
    explicitCounterparts: await loadExplicitCounterparts(
      db,
      accountBookId,
      equityBookings,
    ),
    holdingTransactions,
    cashFlowTransactions,
    executionResidualTransactions,
  };
}
