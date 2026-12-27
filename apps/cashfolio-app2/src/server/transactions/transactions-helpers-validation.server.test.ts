import { withTransactionIssue } from "./transaction-error.test-support";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { Unit } from "../../.prisma-client/enums";
import {
  cleanupTransactionHelpers,
  resetTransactionHelpers,
  validateCreateTransaction,
} from "./transactions-helpers.server.test-support";
describe("transactions helpers", () => {
  beforeEach(resetTransactionHelpers);
  afterEach(cleanupTransactionHelpers);

  test("orders issues by booking and skips the sum when a field is invalid", () => {
    const fields = {
      date: "2026-01-03",
      accountId: "broker",
      description: "",
      unit: Unit.SECURITY,
      symbol: "AAPL",
    };
    expect(() =>
      validateCreateTransaction({
        accountBookId: "book-1",
        description: "",
        bookings: [
          { ...fields, value: "0" },
          { ...fields, value: "1" },
        ],
      }),
    ).toThrow(
      expect.objectContaining({
        code: "transactionValidation",
        issues: [
          { reason: "securityRequired", booking: 1 },
          { reason: "nonzero", booking: 1 },
          { reason: "securityRequired", booking: 2 },
        ],
      }),
    );
  });

  test("requires at least two bookings for transaction creation", () => {
    expect(() =>
      validateCreateTransaction({
        accountBookId: "book-1",
        description: "single booking",
        bookings: [
          {
            date: "2026-01-03T00:00:00.000Z",
            accountId: "asset-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: "100",
          },
        ],
      }),
    ).toThrow(withTransactionIssue({ reason: "minimum" }));
  });

  test("requires balancing sum for bookings in the same unit", () => {
    expect(() =>
      validateCreateTransaction({
        accountBookId: "book-1",
        description: "unbalanced",
        bookings: [
          {
            date: "2026-01-03T00:00:00.000Z",
            accountId: "asset-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: "120",
          },
          {
            date: "2026-01-03T00:00:00.000Z",
            accountId: "equity-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: "-100",
          },
        ],
      }),
    ).toThrow(withTransactionIssue({ reason: "zeroSum" }));
  });

  test("allows mixed-unit simple transfers without enforcing sum-to-zero", () => {
    expect(() =>
      validateCreateTransaction({
        accountBookId: "book-1",
        description: "mixed units",
        bookings: [
          {
            date: "2026-01-03T00:00:00.000Z",
            accountId: "asset-1",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: "120",
          },
          {
            date: "2026-01-03T00:00:00.000Z",
            accountId: "crypto-1",
            description: "",
            unit: Unit.CRYPTOCURRENCY,
            cryptocurrency: "BTC",
            value: "-90",
          },
        ],
      }),
    ).not.toThrow();
  });
});
