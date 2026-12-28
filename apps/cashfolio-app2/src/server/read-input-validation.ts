import { assertRecord, requireStringField } from "./input-validation";

// TanStack infers the caller's request from the validator parameter. Keep the
// transport shape separate from the normalized period returned by each reader.
export type PeriodReadRequest = { accountBookId: string; period?: unknown };

export function readAccountBookInput(data: unknown) {
  assertRecord(data);
  return { accountBookId: requireStringField(data, "accountBookId") };
}

export function readAccountInput(data: unknown) {
  assertRecord(data);
  return {
    ...readAccountBookInput(data),
    accountId: requireStringField(data, "accountId"),
  };
}

export function readTransactionInput(data: unknown) {
  assertRecord(data);
  return {
    ...readAccountBookInput(data),
    transactionId: requireStringField(data, "transactionId"),
  };
}
