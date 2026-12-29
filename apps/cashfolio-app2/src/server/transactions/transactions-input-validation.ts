import {
  requireTransactionVersion,
  type UpdateTransactionInput,
} from "@/shared/transactions/transaction-edit";
import { isBookingAmount } from "@/shared/transactions/booking-amount";
import { rethrowStatementError } from "@/shared/transactions/statement-rejection";
import { transactionError } from "@/shared/transactions/transaction-errors";
import {
  RESOURCE_LIMITS,
  type TransactionLimit,
} from "../../shared/resources/resource-limits";
import { Unit } from "../../.prisma-client/enums";
import { parseUtcDayDate } from "../../shared/date";
import {
  assertRecord,
  optionalField,
  requireArrayField,
  requireBooleanField,
  requireEnumField,
  requireStringField,
  requireTextField,
} from "../input-validation";
import type {
  CreateSimpleTransactionInput,
  CreateTransactionInput,
  CreateTransactionsInput,
  RebookBookingInput,
  RebookBookingsInput,
  DeleteTransactionsInput,
} from "./transactions-types";

function readAmount(value: unknown, booking?: number) {
  if (!isBookingAmount(value))
    throw transactionError({ reason: "invalidAmount", booking });
  return value;
}

function readBookingDate(
  data: Record<string, unknown>,
  booking?: number,
): string {
  const date = data.date;
  if (
    typeof date !== "string" ||
    date.length > RESOURCE_LIMITS.identifier ||
    !parseUtcDayDate(date)
  )
    throw transactionError({ reason: "invalidDate", booking });
  return date;
}

function readDescription(data: Record<string, unknown>, booking?: number) {
  if (
    typeof data.description === "string" &&
    data.description.length > RESOURCE_LIMITS.description
  )
    throw transactionError({ reason: "descriptionLimit", booking });
  return requireTextField(data, "description");
}

function readBooking(
  data: unknown,
  index: number,
): CreateTransactionInput["bookings"][number] {
  assertRecord(data);
  const booking = index + 1;
  const unit = requireEnumField(data, "unit", Object.values(Unit));
  const unitField = (
    field: "currency" | "cryptocurrency" | "symbol" | "tradeCurrency",
    required: boolean,
  ) => {
    const value = data[field];
    if (typeof value === "string" && value.length > RESOURCE_LIMITS.unitCode)
      throw transactionError({ reason: "unitLimit", booking });
    if (!required) return optionalField(data, field, requireTextField);
    if (typeof value !== "string" || !value.trim())
      throw transactionError({
        reason:
          field === "currency"
            ? "currencyRequired"
            : field === "cryptocurrency"
              ? "cryptoRequired"
              : "securityRequired",
        booking,
      });
    return value;
  };

  return {
    date: readBookingDate(data, booking),
    accountId: requireStringField(data, "accountId"),
    description: readDescription(data, booking),
    unit,
    currency: unitField("currency", unit === Unit.CURRENCY),
    cryptocurrency: unitField("cryptocurrency", unit === Unit.CRYPTOCURRENCY),
    symbol: unitField("symbol", unit === Unit.SECURITY),
    tradeCurrency: unitField("tradeCurrency", unit === Unit.SECURITY),
    value: readAmount(data.value, booking),
  };
}

function readTransaction(
  data: unknown,
): Omit<CreateTransactionInput, "accountBookId"> {
  assertRecord(data, "Transaction must be an object.");
  if (
    Array.isArray(data.bookings) &&
    data.bookings.length > RESOURCE_LIMITS.bookingsPerTransaction
  )
    throw transactionError({ reason: "bookingLimit" });
  const bookings = requireArrayField(data, "bookings");
  return {
    description: readDescription(data),
    bookings: Array.from(bookings, readBooking),
  };
}

export function validateCreateTransactionInput(
  data: unknown,
): CreateTransactionInput {
  assertRecord(data);
  const accountBookId = requireStringField(
    data,
    "accountBookId",
    "Account book id is required.",
  );
  return { accountBookId, ...readTransaction(data) };
}

function checkImportLimit(count: number, limit: TransactionLimit) {
  if (count > RESOURCE_LIMITS[limit]) throw { code: "importLimit", limit };
}

export function validateCreateTransactionsInput(
  data: unknown,
): CreateTransactionsInput {
  assertRecord(data);
  if (Array.isArray(data.transactions))
    checkImportLimit(data.transactions.length, "transactions");
  const transactions = requireArrayField(
    data,
    "transactions",
    "Transactions are required.",
  );
  let count = 0;
  // Check aggregate work before parsing any booking payload.
  for (const transaction of transactions) {
    assertRecord(transaction);
    if (Array.isArray(transaction.bookings))
      checkImportLimit(transaction.bookings.length, "bookingsPerTransaction");
    count += requireArrayField(transaction, "bookings").length;
    checkImportLimit(count, "totalBookings");
  }
  const accountBookId = requireStringField(data, "accountBookId");
  try {
    return {
      accountBookId,
      transactions: Array.from(transactions, readTransaction),
    };
  } catch (error) {
    rethrowStatementError(error);
  }
}

export function validateUpdateTransactionInput(
  data: unknown,
): UpdateTransactionInput {
  assertRecord(data);
  const transactionId = requireStringField(
    data,
    "transactionId",
    "Transaction id is required.",
  );
  return {
    ...validateCreateTransactionInput(data),
    transactionId,
    version: requireTransactionVersion(data.version),
  };
}

export function validateCreateSimpleTransactionInput(
  data: unknown,
): CreateSimpleTransactionInput {
  assertRecord(data);
  return {
    accountBookId: requireStringField(
      data,
      "accountBookId",
      "Account book id is required.",
    ),
    accountId: requireStringField(data, "accountId", "Account id is required."),
    counterAccountId: requireStringField(
      data,
      "counterAccountId",
      "Counter account id is required.",
    ),
    date: readBookingDate(data),
    description: readDescription(data),
    amount: readAmount(data.amount),
    direction: requireEnumField(
      data,
      "direction",
      ["DEBIT", "CREDIT"] as const,
      "Direction must be either DEBIT or CREDIT.",
    ),
  };
}

export function validateRebookBookingInput(data: unknown): RebookBookingInput {
  assertRecord(data);
  return {
    accountBookId: requireStringField(
      data,
      "accountBookId",
      "Account book id is required.",
    ),
    bookingId: requireStringField(data, "bookingId", "Booking id is required."),
    allowArchivedTarget: optionalField(
      data,
      "allowArchivedTarget",
      requireBooleanField,
    ),
    targetAccountId: requireStringField(
      data,
      "targetAccountId",
      "Target account id is required.",
    ),
  };
}

export function validateDeleteTransactionInput(data: unknown): {
  transactionId: string;
  accountBookId: string;
} {
  assertRecord(data);
  return {
    transactionId: requireStringField(
      data,
      "transactionId",
      "Transaction id is required.",
    ),
    accountBookId: requireStringField(
      data,
      "accountBookId",
      "Account book id is required.",
    ),
  };
}

function readBulkIds(data: Record<string, unknown>, field: string): string[] {
  const selected = data[field];
  if (Array.isArray(selected) && selected.length > RESOURCE_LIMITS.bulkItems)
    throw transactionError({ reason: "bulkLimit" });
  const ids = requireArrayField(data, field);
  if (ids.length === 0) throw new Error("Select at least one item.");
  return [
    ...new Set(
      ids.map((id) =>
        requireStringField(
          { id },
          "id",
          "Each item id must be a nonempty string.",
        ),
      ),
    ),
  ];
}

export function validateRebookBookingsInput(
  data: unknown,
): RebookBookingsInput {
  assertRecord(data);
  return {
    accountBookId: requireStringField(data, "accountBookId"),
    bookingIds: readBulkIds(data, "bookingIds"),
    allowArchivedTarget: optionalField(
      data,
      "allowArchivedTarget",
      requireBooleanField,
    ),
    targetAccountId: requireStringField(data, "targetAccountId"),
  };
}

export function validateDeleteTransactionsInput(
  data: unknown,
): DeleteTransactionsInput {
  assertRecord(data);
  return {
    accountBookId: requireStringField(data, "accountBookId"),
    transactionIds: readBulkIds(data, "transactionIds"),
  };
}
