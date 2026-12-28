import {
  readTransactionForEdit,
  transactionVersion,
} from "./transaction-version.server";
import { transactionError } from "@/shared/transactions/transaction-errors";
import { readTransactionInput } from "../read-input-validation";
import { createServerFn } from "@tanstack/react-start";
import { prisma } from "../../prisma.server";
import type { Unit } from "../../.prisma-client/enums";
import { ensureAuthorizedForAccountBookId } from "../../account-books/functions.server";
import { bookingSides } from "@/shared/transactions/booking-amount";

export const getTransaction = createServerFn({ method: "GET" })
  .validator(readTransactionInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    const transaction = await prisma.$transaction(
      (tx) => readTransactionForEdit(tx, data),
      { isolationLevel: "RepeatableRead" },
    );
    if (!transaction) throw transactionError({ reason: "missingTransactions" });

    return {
      id: transaction.id,
      version: transactionVersion(transaction),
      description: transaction.description,
      bookings: transaction.bookings.map((b) => ({
        date: b.date.toISOString(),
        account: b.accountId,
        description: b.description,
        unit: b.unit as Unit,
        currency: b.currency ?? undefined,
        cryptocurrency: b.cryptocurrency ?? undefined,
        symbol: b.symbol ?? undefined,
        tradeCurrency: b.tradeCurrency ?? undefined,
        ...bookingSides(b.value.toFixed()),
      })),
    };
  });
