import { toMoney } from "../../shared/money";
import type { BookReadClient } from "../book-read-client";

import type { HoldingTransactionInput } from "./types";

const TRANSACTIONS_PAGE_SIZE = 200;

type LoadHoldingTransactionsArgs = {
  accountBookId: string;
  holdingAccountIds: string[];
  openingBalanceAccountIds: string[];
  queryStart: Date;
  queryEndExclusive: Date;
};

export async function loadHoldingTransactions(
  args: LoadHoldingTransactionsArgs,
  db: Pick<BookReadClient, "transaction">,
): Promise<HoldingTransactionInput[]> {
  const results: HoldingTransactionInput[] = [];
  if (args.holdingAccountIds.length === 0) {
    return results;
  }

  let nextTransactionIdCursor: string | undefined;

  while (true) {
    const transactionsPage = await loadHoldingTransactionsPage(
      {
        ...args,
        nextTransactionIdCursor,
      },
      db,
    );
    if (transactionsPage.length === 0) {
      break;
    }

    results.push(...transactionsPage.map(mapHoldingTransaction));

    nextTransactionIdCursor = transactionsPage[transactionsPage.length - 1].id;
    if (transactionsPage.length < TRANSACTIONS_PAGE_SIZE) {
      break;
    }
  }

  return results;
}

type HoldingTransactionsPage = Awaited<
  ReturnType<typeof loadHoldingTransactionsPage>
>;
type HoldingTransactionPageRow = HoldingTransactionsPage[number];

async function loadHoldingTransactionsPage(
  args: LoadHoldingTransactionsArgs & {
    nextTransactionIdCursor: string | undefined;
  },
  db: Pick<BookReadClient, "transaction">,
) {
  return db.transaction.findMany({
    where: getHoldingTransactionsWhere(args),
    orderBy: { id: "asc" },
    take: TRANSACTIONS_PAGE_SIZE,
    ...(args.nextTransactionIdCursor
      ? {
          cursor: {
            id_accountBookId: {
              id: args.nextTransactionIdCursor,
              accountBookId: args.accountBookId,
            },
          },
          skip: 1,
        }
      : {}),
    select: {
      id: true,
      description: true,
      bookings: {
        select: {
          id: true,
          description: true,
          accountId: true,
          date: true,
          value: true,
          unit: true,
          currency: true,
          cryptocurrency: true,
          symbol: true,
          tradeCurrency: true,
          account: {
            select: {
              type: true,
              equityAccountSubtype: true,
            },
          },
        },
        orderBy: [{ date: "asc" }, { id: "asc" }],
      },
    },
  });
}

function getHoldingTransactionsWhere(args: LoadHoldingTransactionsArgs) {
  return {
    accountBookId: args.accountBookId,
    AND: [
      {
        bookings: {
          some: {
            accountId: {
              in: args.holdingAccountIds,
            },
            date: {
              gte: args.queryStart,
              lt: args.queryEndExclusive,
            },
          },
        },
      },
      {
        bookings: {
          none: {
            date: {
              gte: args.queryEndExclusive,
            },
          },
        },
      },
      {
        bookings: {
          none: { accountId: { in: args.openingBalanceAccountIds } },
        },
      },
    ],
  };
}

function mapHoldingTransaction(
  transaction: HoldingTransactionPageRow,
): HoldingTransactionInput {
  return {
    id: transaction.id,
    bookings: transaction.bookings.map((booking) => ({
      id: booking.id,
      description: booking.description,
      transactionDescription: transaction.description,
      transactionId: transaction.id,
      accountId: booking.accountId,
      date: booking.date,
      value: toMoney(booking.value),
      unit: booking.unit,
      currency: booking.currency,
      cryptocurrency: booking.cryptocurrency,
      symbol: booking.symbol,
      tradeCurrency: booking.tradeCurrency,
      accountType: booking.account.type,
      equityAccountSubtype: booking.account.equityAccountSubtype,
    })),
  };
}
