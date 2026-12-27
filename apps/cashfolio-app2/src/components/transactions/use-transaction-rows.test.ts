import { describe, expect, it } from "vitest";
import { createAppI18n } from "@/i18n";
import { transactionDescription } from "./use-transaction-rows";

describe("transaction descriptions", () => {
  const t = createAppI18n("de").getFixedT(null, "transactions");
  const row = {
    description: "Opening balance adjustment: Checking",
    isOpeningBalancesTransaction: true,
  };
  it("localizes only generated descriptions and retains the stored name", () => {
    expect(transactionDescription(row, t)).toBe(
      "Eröffnungssaldoanpassung: Checking",
    );
    expect(
      transactionDescription(
        row,
        createAppI18n("en").getFixedT(null, "transactions"),
      ),
    ).toBe(row.description);
    expect(
      transactionDescription({ ...row, hasBookingDescription: true }, t),
    ).toBe(row.description);
    expect(
      transactionDescription(
        { ...row, isOpeningBalancesTransaction: false },
        t,
      ),
    ).toBe(row.description);
    expect(transactionDescription({ ...row, description: "Savings" }, t)).toBe(
      "Savings",
    );
  });
  it("uses the virtual row flag even when real transactions have the same text", () => {
    const carry = {
      description: "Balance carried forward",
      isOpeningBalancesTransaction: false,
    };
    expect(transactionDescription(carry, t)).toBe(carry.description);
    expect(
      transactionDescription({ ...carry, isVirtualCarryOver: true }, t),
    ).toBe("Saldovortrag");
  });
});
