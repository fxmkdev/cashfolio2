import { describe, expect, test } from "vitest";
import { Unit } from "@/.prisma-client/enums";
import {
  getBookingUnitIssue,
  hasBookingImbalance,
  hasSingleBookingUnit,
} from "./booking-validation";

describe("booking unit validation", () => {
  test.each([
    [{}, "requiredUnit"],
    [{ unit: Unit.CURRENCY }, "currencyRequired"],
    [{ unit: Unit.CRYPTOCURRENCY }, "cryptoRequired"],
    [{ unit: Unit.SECURITY, symbol: "AAPL" }, "securityRequired"],
    [{ unit: Unit.SECURITY, tradeCurrency: "USD" }, "securityRequired"],
    [{ unit: Unit.CURRENCY, currency: "CHF" }, null],
    [{ unit: Unit.CRYPTOCURRENCY, cryptocurrency: "BTC" }, null],
    [{ unit: Unit.SECURITY, symbol: "AAPL", tradeCurrency: "USD" }, null],
  ])("checks required fields for %j", (booking, issue) => {
    expect(getBookingUnitIssue(booking)).toBe(issue);
  });

  test("distinguishes no units from a single unit", () => {
    expect(hasSingleBookingUnit([])).toBe(false);
    expect(
      hasSingleBookingUnit([{ unit: Unit.CURRENCY, currency: "CHF" }]),
    ).toBe(true);
  });

  test("balances securities by symbol regardless of pricing currency", () => {
    const debit = {
      unit: Unit.SECURITY,
      symbol: "AAPL",
      tradeCurrency: "USD",
      value: 2,
    };
    const credit = { ...debit, tradeCurrency: "CHF", value: -1 };
    expect(hasBookingImbalance([debit, credit])).toBe(true);
    expect(hasBookingImbalance([debit, { ...credit, value: -2 }])).toBe(false);
    expect(hasBookingImbalance([debit, { ...credit, symbol: "MSFT" }])).toBe(
      false,
    );
  });
});
