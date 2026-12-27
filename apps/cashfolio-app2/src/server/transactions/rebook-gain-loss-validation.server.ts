import { transactionError } from "@/shared/transactions/transaction-errors";
import type { Prisma } from "../../.prisma-client/client";
import {
  type AccountType,
  type EquityAccountSubtype,
} from "../../.prisma-client/enums";
import { prisma } from "../../prisma.server";
import { validateGainLossSimpleTransactionInvariant } from "../../shared/transactions/gain-loss-transaction-invariant";

type AccountTypeMeta = {
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
};

export async function validateRebookGainLossSimpleTransactionInvariant(
  args: {
    accountBookId: string;
    transactionId: string;
    bookingId: string;
    targetAccount: AccountTypeMeta;
  },
  db: Pick<Prisma.TransactionClient, "booking"> = prisma,
) {
  const transactionBookings = await db.booking.findMany({
    where: {
      accountBookId: args.accountBookId,
      transactionId: args.transactionId,
    },
    select: {
      id: true,
      account: {
        select: {
          type: true,
          equityAccountSubtype: true,
        },
      },
    },
  });

  const gainLossInvariantError = validateGainLossSimpleTransactionInvariant(
    transactionBookings.map((transactionBooking) =>
      transactionBooking.id === args.bookingId
        ? args.targetAccount
        : transactionBooking.account,
    ),
  );
  if (gainLossInvariantError) {
    throw transactionError({ reason: "gainLossPair" });
  }
}
