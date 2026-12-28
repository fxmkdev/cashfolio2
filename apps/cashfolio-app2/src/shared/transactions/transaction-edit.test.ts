import { expect, it } from "vitest";
import { createLatestTransactionRequest } from "./latest-transaction-request";
import { transactionEditInput, type TransactionEdit } from "./transaction-edit";
import { transactionError } from "./transaction-errors";

it("blocks edits loaded from an old server even if a draft supplies a version", () => {
  const draft = {
    description: "Unsaved",
    bookings: [],
    version: "a".repeat(64),
  };
  expect(() =>
    transactionEditInput("book", { id: "tx", version: "" }, draft),
  ).toThrow(transactionError({ reason: "staleEdit" }));
});

it("ignores an overlapping response even if it could upgrade the mounted draft's version", async () => {
  const latest = createLatestTransactionRequest();
  let resolve!: (value: TransactionEdit) => void;
  const pending = new Promise<TransactionEdit>((done) => {
    resolve = done;
  });
  const original = { id: "same", version: "a".repeat(64) };
  let editing: TransactionEdit | undefined;
  const accept = (edit: TransactionEdit) => {
    editing = edit;
  };
  const earlier = latest.load(() => pending, accept);
  await latest.load(async () => original, accept);
  resolve({ id: "same", version: "b".repeat(64) });
  await earlier;
  expect(editing).toBe(original);
});
