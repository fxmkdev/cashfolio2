import { expect, it } from "vitest";
import { transactionEditInput } from "./transaction-edit";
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
