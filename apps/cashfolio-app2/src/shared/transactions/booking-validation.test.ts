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
    [
      { unit: Unit.SECURITY, symbol: "  ", tradeCurrency: "USD" },
      "securityRequired",
    ],
    [{ unit: Unit.CURRENCY, currency: " " }, "currencyRequired"],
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

  test("keeps all carry digits when 100 bookings cancel", () => {
    const max = "9".repeat(35) + "." + "9".repeat(30);
    const next = max.slice(0, -1) + "8";
    const booking = (value: string) => ({
      unit: Unit.CURRENCY,
      currency: "CHF",
      value,
    });
    const entries = [
      ...Array.from({ length: 50 }, () => booking(max)),
      ...Array.from({ length: 50 }, () => booking("-" + max)),
    ];
    expect(hasBookingImbalance(entries)).toBe(false);
    entries[0] = booking(next);
    expect(hasBookingImbalance(entries)).toBe(true);
    expect(hasBookingImbalance(entries.reverse())).toBe(true);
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
