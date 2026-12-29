import type { UpdateTransactionInput } from "@/shared/transactions/transaction-edit";
import {
  readTransactionForEdit,
  transactionVersion,
} from "./transaction-version.server";
import { rethrowStatementError } from "@/shared/transactions/statement-rejection";
import { transactionError } from "@/shared/transactions/transaction-errors";
import type { Prisma } from "../../.prisma-client/client";
import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import { toMoney } from "../../shared/money";
import { validateRebookGainLossSimpleTransactionInvariant } from "./rebook-gain-loss-validation.server";
import { validateRebookBookingTarget } from "./rebook-booking-validation";
import {
  buildTransactionCreateData,
  requireUtcDayDate,
  validateAccountTypeBookings,
  validateCreateTransaction,
  validateTransactionAccounts,
} from "./transactions-helpers.server";
import type {
  CreateTransactionInput,
  CreateTransactionsInput,
  RebookBookingInput,
} from "./transactions-types";

export type { AccountBookMutationResult as TransactionMutationOperationResult } from "../run-account-book-mutation.server";

type DeleteTransactionInput = {
  transactionId: string;
  accountBookId: string;
};

export async function updateTransactionOperation(
  data: UpdateTransactionInput,
  tx: Prisma.TransactionClient,
) {
  const existingOpeningBookingCount = await tx.booking.count({
    where: {
      accountBookId: data.accountBookId,
      transactionId: data.transactionId,
      account: {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      },
    },
  });
  if (existingOpeningBookingCount > 0) {
    throw transactionError({ reason: "opening" });
  }

  const current = await readTransactionForEdit(tx, data);
  if (!current || transactionVersion(current) !== data.version)
    throw transactionError({ reason: "staleEdit" });

  const normalizedInput = validateCreateTransaction(data);
  await validateAccountTypeBookings(
    normalizedInput.bookings,
    data.accountBookId,
    tx,
  );

  await tx.booking.deleteMany({
    where: {
      transactionId: data.transactionId,
      accountBookId: data.accountBookId,
    },
  });
  await tx.transaction.update({
    where: {
      id_accountBookId: {
        id: data.transactionId,
        accountBookId: data.accountBookId,
      },
    },
    data: {
      description: data.description,
      bookings: {
        create: normalizedInput.bookings.map((b, sortOrder) => ({
          date: requireUtcDayDate(b.date),
          description: b.description,
          account: {
            connect: {
              id_accountBookId: {
                id: b.accountId,
                accountBookId: data.accountBookId,
              },
            },
          },
          unit: b.unit,
          currency: b.currency,
          cryptocurrency: b.cryptocurrency,
          symbol: b.symbol,
          tradeCurrency: b.tradeCurrency,
          value: b.value.toFixed(),
          sortOrder,
          accountBook: {
            connect: { id: data.accountBookId },
          },
        })),
      },
    },
  });
  return { data: undefined, invalidatePeriodCache: true };
}

export async function createTransactionOperation(
  data: CreateTransactionInput,
  tx: Prisma.TransactionClient,
) {
  const normalizedInput = validateCreateTransaction(data);
  await validateAccountTypeBookings(
    normalizedInput.bookings,
    data.accountBookId,
    tx,
  );

  const transaction = await tx.transaction.create({
    data: buildTransactionCreateData(normalizedInput),
  });
  return { data: transaction, invalidatePeriodCache: true };
}

async function validateStatementTransactions(
  data: CreateTransactionsInput,
  tx: Prisma.TransactionClient,
) {
  try {
    const inputs = data.transactions.map((transaction) =>
      validateCreateTransaction({
        ...transaction,
        accountBookId: data.accountBookId,
      }),
    );
    await validateTransactionAccounts(inputs, data.accountBookId, tx);
    return inputs;
  } catch (error) {
    rethrowStatementError(error);
  }
}

export async function createTransactionsOperation(
  data: CreateTransactionsInput,
  tx: Prisma.TransactionClient,
) {
  const createInputs = await validateStatementTransactions(data, tx);

  const transactions = await Promise.all(
    createInputs.map((createInput) =>
      tx.transaction.create({
        data: buildTransactionCreateData(createInput),
      }),
    ),
  );

  return { data: transactions, invalidatePeriodCache: transactions.length > 0 };
}

export async function rebookBookingOperation(
  data: RebookBookingInput,
  tx: Prisma.TransactionClient,
) {
  const [booking, targetAccount, accountBook] = await Promise.all([
    tx.booking.findUnique({
      where: {
        id_accountBookId: {
          id: data.bookingId,
          accountBookId: data.accountBookId,
        },
      },
      select: {
        id: true,
        date: true,
        accountId: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
        value: true,
        transactionId: true,
      },
    }),
    tx.account.findUnique({
      where: {
        id_accountBookId: {
          id: data.targetAccountId,
          accountBookId: data.accountBookId,
        },
      },
      select: {
        id: true,
        isActive: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
        type: true,
        equityAccountSubtype: true,
      },
    }),
    tx.accountBook.findUniqueOrThrow({
      where: { id: data.accountBookId },
      select: { startDate: true },
    }),
  ]);

  if (!booking) {
    throw transactionError({ reason: "missingBookings" });
  }
  if (!targetAccount) {
    throw transactionError({ reason: "missingTarget" });
  }
  const sourceTransactionOpeningBookingCount = await tx.booking.count({
    where: {
      accountBookId: data.accountBookId,
      transactionId: booking.transactionId,
      account: {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      },
    },
  });

  validateRebookBookingTarget({
    allowArchivedTarget: data.allowArchivedTarget,
    booking: {
      accountId: booking.accountId,
      date: booking.date,
      unit: booking.unit,
      currency: booking.currency,
      cryptocurrency: booking.cryptocurrency,
      symbol: booking.symbol,
      tradeCurrency: booking.tradeCurrency,
      value: toMoney(booking.value),
    },
    targetAccount,
    accountBookStartDate: accountBook.startDate,
    sourceTransactionContainsOpeningBalancesBooking:
      sourceTransactionOpeningBookingCount > 0,
  });

  await validateRebookGainLossSimpleTransactionInvariant(
    {
      accountBookId: data.accountBookId,
      transactionId: booking.transactionId,
      bookingId: booking.id,
      targetAccount,
    },
    tx,
  );

  await tx.booking.update({
    where: {
      id_accountBookId: {
        id: booking.id,
        accountBookId: data.accountBookId,
      },
    },
    data: {
      account: {
        connect: {
          id_accountBookId: {
            id: targetAccount.id,
            accountBookId: data.accountBookId,
          },
        },
      },
    },
  });
  return {
    data: { transactionId: booking.transactionId },
    invalidatePeriodCache: true,
  };
}

export async function deleteTransactionOperation(
  data: DeleteTransactionInput,
  tx: Prisma.TransactionClient,
) {
  const openingBookingCount = await tx.booking.count({
    where: {
      accountBookId: data.accountBookId,
      transactionId: data.transactionId,
      account: {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      },
    },
  });
  if (openingBookingCount > 0) {
    throw transactionError({ reason: "opening" });
  }
  await tx.transaction.delete({
    where: {
      id_accountBookId: {
        id: data.transactionId,
        accountBookId: data.accountBookId,
      },
    },
  });
  return { data: undefined, invalidatePeriodCache: true };
}
