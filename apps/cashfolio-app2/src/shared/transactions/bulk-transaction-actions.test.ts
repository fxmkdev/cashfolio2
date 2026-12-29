import { describe, expect, it } from "vitest";
import {
  getBulkTransactionIds,
  isBulkActionRowSelectable,
} from "./bulk-transaction-actions";

const row = {
  id: "booking",
  transactionId: "transaction",
  isOpeningBalancesTransaction: false,
};
describe("bulk transaction selection", () => {
  it("excludes protected, virtual, and missing rows", () => {
    expect(isBulkActionRowSelectable(row)).toBe(true);
    expect(isBulkActionRowSelectable(undefined)).toBe(false);
    expect(
      isBulkActionRowSelectable({ ...row, isOpeningBalancesTransaction: true }),
    ).toBe(false);
    expect(
      isBulkActionRowSelectable({ ...row, isVirtualCarryOver: true }),
    ).toBe(false);
  });
  it("deduplicates transactions from selected bookings", () => {
    expect(
      getBulkTransactionIds([
        row,
        { ...row, id: "second" },
        { ...row, transactionId: "other" },
      ]),
    ).toEqual(["transaction", "other"]);
  });
});
