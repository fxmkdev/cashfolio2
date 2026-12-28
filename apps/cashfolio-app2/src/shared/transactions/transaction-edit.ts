import { transactionError } from "./transaction-errors";
import type { TransactionMutationValues } from "./transaction-input";

export type TransactionEdit = { id: string; version: string };

export type UpdateTransactionInput = TransactionMutationValues & {
  accountBookId: string;
  transactionId: string;
  version: string;
};

export function requireTransactionVersion(version: unknown): string {
  if (typeof version !== "string" || !/^[0-9a-f]{64}$/.test(version))
    throw transactionError({ reason: "staleEdit" });
  return version;
}

export function transactionEditInput(
  accountBookId: string,
  original: TransactionEdit,
  values: TransactionMutationValues,
): UpdateTransactionInput {
  return {
    ...values,
    accountBookId,
    transactionId: original.id,
    // An older server can return a draft without a version.
    version: requireTransactionVersion(original.version),
  };
}
