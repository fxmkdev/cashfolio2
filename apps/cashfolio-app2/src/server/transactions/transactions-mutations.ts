import { runAccountBookMutation } from "../run-account-book-mutation.server";
import { createServerFn } from "@tanstack/react-start";
import {
  validateCreateTransactionInput,
  validateCreateTransactionsInput,
  validateUpdateTransactionInput,
  validateCreateSimpleTransactionInput,
  validateRebookBookingInput,
  validateDeleteTransactionInput,
  validateDeleteTransactionsInput,
  validateRebookBookingsInput,
} from "./transactions-input-validation";
import { createSimpleTransactionOperation } from "./create-simple-transaction.server";
import {
  createTransactionOperation,
  createTransactionsOperation,
  deleteTransactionOperation,
  rebookBookingOperation,
  updateTransactionOperation,
} from "./transactions-mutation-operations.server";

import {
  deleteTransactionsOperation,
  rebookBookingsOperation,
} from "./transactions-bulk-operations.server";

export const updateTransaction = createServerFn({ method: "POST" })
  .validator(validateUpdateTransactionInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      updateTransactionOperation(data, tx),
    ),
  );

export const createTransaction = createServerFn({ method: "POST" })
  .validator(validateCreateTransactionInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      createTransactionOperation(data, tx),
    ),
  );

export const createTransactions = createServerFn({ method: "POST" })
  .validator(validateCreateTransactionsInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      createTransactionsOperation(data, tx),
    ),
  );

export const createSimpleTransaction = createServerFn({ method: "POST" })
  .validator(validateCreateSimpleTransactionInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      createSimpleTransactionOperation(data, tx),
    ),
  );

export const rebookBooking = createServerFn({ method: "POST" })
  .validator(validateRebookBookingInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      rebookBookingOperation(data, tx),
    ),
  );

export const deleteTransaction = createServerFn({ method: "POST" })
  .validator(validateDeleteTransactionInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      deleteTransactionOperation(data, tx),
    ),
  );

export const rebookBookings = createServerFn({ method: "POST" })
  .validator(validateRebookBookingsInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      rebookBookingsOperation(data, tx),
    ),
  );

export const deleteTransactions = createServerFn({ method: "POST" })
  .validator(validateDeleteTransactionsInput)
  .handler(async ({ data }) =>
    runAccountBookMutation(data.accountBookId, (tx) =>
      deleteTransactionsOperation(data, tx),
    ),
  );
