import { isPositiveBookingAmount } from "@/shared/transactions/booking-amount";
import type { Prisma } from "../../.prisma-client/client";
import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import { getSimpleTransactionUnitIdentifier } from "../../shared/accounts/account-utils";
import { parseUtcDayDate } from "../../shared/date";
import { transactionError } from "@/shared/transactions/transaction-errors";
import {
  type AccountTypeMeta,
  accountTypeMeta,
  buildTransactionCreateData,
  getBookingUnitFields,
  validateAccountTypeBookingsWithAccounts,
  validateCreateTransaction,
} from "./transactions-helpers.server";
import type {
  CreateSimpleTransactionInput,
  CreateTransactionInput,
} from "./transactions-types";

function validateSimpleInput(data: CreateSimpleTransactionInput) {
  if (!isPositiveBookingAmount(data.amount)) {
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

  return bookingDate;
}

async function loadSimpleAccounts(
  data: CreateSimpleTransactionInput,
  tx: Prisma.TransactionClient,
) {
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

  if (!currentAccount)
    throw transactionError({ reason: "missingCurrentAccount" });
  if (!counterAccount) throw transactionError({ reason: "missingAccount" });
  return { currentAccount, counterAccount, accountBook };
}

function validateSimpleAccounts(
  data: CreateSimpleTransactionInput,
  currentAccount: AccountTypeMeta,
  counterAccount: AccountTypeMeta & { isActive: boolean },
) {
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
}

function buildSimpleInput(
  data: CreateSimpleTransactionInput,
  bookingDate: Date,
  currentAccount: AccountTypeMeta,
  counterAccount: AccountTypeMeta,
): CreateTransactionInput {
  const currentBookingUnitFields = getBookingUnitFields(
    currentAccount,
    "current account",
  );
  const counterBookingUnitFields =
    counterAccount.type === AccountType.EQUITY
      ? currentBookingUnitFields
      : getBookingUnitFields(counterAccount, "counter account");

  const debit = data.direction === "DEBIT";
  return {
    accountBookId: data.accountBookId,
    description: data.description,
    bookings: [
      {
        date: bookingDate.toISOString(),
        accountId: currentAccount.id,
        description: "",
        ...currentBookingUnitFields,
        value: debit ? data.amount : `-${data.amount}`,
      },
      {
        date: bookingDate.toISOString(),
        accountId: counterAccount.id,
        description: "",
        ...counterBookingUnitFields,
        value: debit ? `-${data.amount}` : data.amount,
      },
    ],
  };
}

export async function createSimpleTransactionOperation(
  data: CreateSimpleTransactionInput,
  tx: Prisma.TransactionClient,
) {
  const bookingDate = validateSimpleInput(data);
  const { currentAccount, counterAccount, accountBook } =
    await loadSimpleAccounts(data, tx);
  validateSimpleAccounts(data, currentAccount, counterAccount);
  const createInput = buildSimpleInput(
    data,
    bookingDate,
    currentAccount,
    counterAccount,
  );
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
