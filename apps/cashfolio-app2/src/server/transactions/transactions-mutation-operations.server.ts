import type { StatementRejection } from "@/shared/transactions/statement-rejection";
import { transactionError, transactionIssues, type TransactionIssue } from "@/shared/transactions/transaction-errors";
import type { Prisma } from "../../.prisma-client/client";
import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import { getSimpleTransactionUnitIdentifier } from "../../shared/accounts/account-utils";
import { parseUtcDayDate } from "../../shared/date";
import { toMoney } from "../../shared/money";
import { validateRebookGainLossSimpleTransactionInvariant } from "./rebook-gain-loss-validation.server";
import { validateRebookBookingTarget } from "./rebook-booking-validation";
import {
  accountTypeMeta,
  buildTransactionCreateData,
  getBookingUnitFields,
  requireUtcDayDate,
  validateAccountTypeBookings,
  validateAccountTypeBookingsWithAccounts,
  validateCreateTransaction,
} from "./transactions-helpers.server";
import type {
  CreateSimpleTransactionInput,
  CreateTransactionInput,
  CreateTransactionsInput,
  RebookBookingInput,
} from "./transactions-types";

export type TransactionMutationOperationResult<T = undefined> = {
  data: T;
  invalidatePeriodCache: boolean;
};

type UpdateTransactionInput = CreateTransactionInput & {
  transactionId: string;
};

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
          value: toMoney(b.value).toString(),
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

// An import reports one actionable failure, without a booking index from
// an individual transaction in the batch.
function statementIssue(issue: TransactionIssue): StatementRejection {
  switch(issue.reason) {
    case "earlyDate": return { reason: issue.reason, date: issue.date };
    case "minimum":
    case "incomeDebit":
    case "expenseCredit":
    case "gainLossPair":
    case "opening":
      return {reason: issue.reason};
    case "accountMismatch": return {reason: "unitMismatch"};
    case "zeroSum": return {reason: "sum"};
    default: return {reason: "invalid"};
  }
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
    for (const input of inputs)
      await validateAccountTypeBookings(
        input.bookings,
        input.accountBookId,
        tx,
      );
    return inputs;
  } catch (error) {
    const firstIssue = transactionIssues(error)?.[0];
    if (firstIssue) throw { code: "statementRejected", ...statementIssue(firstIssue) };
    throw error;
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

export async function createSimpleTransactionOperation(
  data: CreateSimpleTransactionInput,
  tx: Prisma.TransactionClient,
) {
  if (!Number.isFinite(data.amount) || data.amount <= 0) {
    throw transactionError({ reason: "positive" });
  }
  if (data.direction !== "DEBIT" && data.direction !== "CREDIT") {
    throw transactionError({ reason: "invalidDirection" });
  }

  if (typeof data.date !== "string" || data.date.trim() === "") {
    throw transactionError({ reason: "dateRequired" });
  }

  const bookingDate = parseUtcDayDate(data.date);

  if (!bookingDate) {
    throw transactionError({ reason: "invalidDate" });
  }

  if (data.accountId === data.counterAccountId) {
    throw transactionError({ reason: "differentAccount" });
  }

  const [accounts, accountBook] = await Promise.all([
    tx.account.findMany({
      where: {
        accountBookId: data.accountBookId,
        id: { in: [data.accountId, data.counterAccountId] },
      },
      select: {
        id: true,
        type: true,
        equityAccountSubtype: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
        isActive: true,
      },
    }),
    tx.accountBook.findUniqueOrThrow({
      where: { id: data.accountBookId },
      select: { startDate: true },
    }),
  ]);

  const currentAccount = accounts.find(
    (account) => account.id === data.accountId,
  );
  const counterAccount = accounts.find(
    (account) => account.id === data.counterAccountId,
  );

  if (!currentAccount) {
    throw transactionError({ reason: "missingAccount" });
  }
  if (!counterAccount) {
    throw transactionError({ reason: "missingAccount" });
  }

  if (currentAccount.type !== AccountType.BALANCE) {
    throw transactionError({ reason: "simpleBalance" });
  }

  if (!counterAccount.isActive) {
    throw transactionError({ reason: "counterActive" });
  }

  const currentUnitIdentifier =
    getSimpleTransactionUnitIdentifier(currentAccount);
  if (!currentUnitIdentifier) {
    throw transactionError({ reason: "simpleUnit" });
  }

  if (
    counterAccount.type !== AccountType.EQUITY &&
    counterAccount.type !== AccountType.BALANCE
  ) {
    throw transactionError({ reason: "unsupported" });
  }

  if (counterAccount.type === AccountType.BALANCE) {
    const counterUnitIdentifier =
      getSimpleTransactionUnitIdentifier(counterAccount);
    if (!counterUnitIdentifier) {
      throw transactionError({ reason: "targetUnit" });
    }
    if (counterUnitIdentifier !== currentUnitIdentifier) {
      throw transactionError({ reason: "accountMismatch" });
    }
  }

  if (
    counterAccount.type === AccountType.EQUITY &&
    counterAccount.equityAccountSubtype === EquityAccountSubtype.INCOME &&
    data.direction !== "DEBIT"
  ) {
    throw transactionError({ reason: "incomeDirection" });
  }
  if (
    counterAccount.type === AccountType.EQUITY &&
    counterAccount.equityAccountSubtype === EquityAccountSubtype.EXPENSE &&
    data.direction !== "CREDIT"
  ) {
    throw transactionError({ reason: "expenseDirection" });
  }

  const currentBookingUnitFields = getBookingUnitFields(
    currentAccount,
    "current account",
  );
  const counterBookingUnitFields =
    counterAccount.type === AccountType.EQUITY
      ? currentBookingUnitFields
      : getBookingUnitFields(counterAccount, "counter account");

  const currentValue = data.direction === "DEBIT" ? data.amount : -data.amount;
  const createInput: CreateTransactionInput = {
    accountBookId: data.accountBookId,
    description: data.description,
    bookings: [
      {
        date: bookingDate.toISOString(),
        accountId: currentAccount.id,
        description: "",
        ...currentBookingUnitFields,
        value: currentValue,
      },
      {
        date: bookingDate.toISOString(),
        accountId: counterAccount.id,
        description: "",
        ...counterBookingUnitFields,
        value: -currentValue,
      },
    ],
  };

  const normalizedInput = validateCreateTransaction(createInput);
  const accountMap = new Map(
    [currentAccount, counterAccount].map((account) => [
      account.id,
      accountTypeMeta(account),
    ]),
  );
  validateAccountTypeBookingsWithAccounts(
    normalizedInput.bookings,
    accountMap,
    {
      accountBookStartDate: accountBook.startDate,
    },
  );

  const transaction = await tx.transaction.create({
    data: buildTransactionCreateData(normalizedInput),
  });
  return { data: transaction, invalidatePeriodCache: true };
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
