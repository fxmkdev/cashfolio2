import { withTransactionIssue } from "./transaction-error.test-support";
import { createAppI18n } from "@/i18n";
import { describe, expect, test } from "vitest";
import { AccountType, Unit } from "../../.prisma-client/enums";
import {
  buildTransactionCreateData,
  validateCreateTransaction,
} from "./transactions-helpers.server.test-support";
describe("exact monetary transaction validation", () => {
  function transaction(values: number[]) {
    return {
      accountBookId: "book-1",
      description: "precision regression",
      bookings: values.map((value, index) => ({
        accountId: `asset-${index}`,
        description: "",
        date: "2026-01-01T00:00:00.000Z",
        unit: Unit.CURRENCY,
        currency: "CHF",
        value,
      })),
    };
  }

  test.each([
    { values: [0.1, 0.2, -0.3], split: true, server: true },
    { values: [1, -0.9999], split: false, server: false },
    { values: [1, -0.999999999], split: false, server: false },
    // The split editor sums each side separately. The server adds signed values in order.
    { values: [1e30, 1e-12, -1e30], split: true, server: true },
    { values: [1e30, -1e30, 1e-12], split: true, server: false },
  ])(
    "preserves split and server balance results for $values",
    async ({ values, split, server }) => {
      const { validateEditTransactionBookingsRoot } =
        await import("../../components/transaction-editor/edit-transaction-modal-validation");
      const input = transaction(values);
      const uiError = validateEditTransactionBookingsRoot({
        t: createAppI18n("en").getFixedT(null, "transactions"),
        locale: "en-CH",
        bookings: input.bookings.map((booking, index) => ({
          key: String(index),
          account: booking.accountId,
          unit: booking.unit,
          currency: booking.currency,
          debit: booking.value > 0 ? booking.value : undefined,
          credit: booking.value < 0 ? -booking.value : undefined,
        })),
        accounts: input.bookings.map((booking) => ({
          value: booking.accountId,
          label: booking.accountId,
          type: AccountType.BALANCE,
          unit: Unit.CURRENCY,
        })),
        thousandSeparator: "'",
        decimalSeparator: ".",
      });
      expect(uiError === null).toBe(split);
      if (server) {
        expect(() => validateCreateTransaction(input)).not.toThrow();
      } else {
        expect(() => validateCreateTransaction(input)).toThrow(
          withTransactionIssue({ reason: "zeroSum" }),
        );
      }
    },
  );

  test.each([0, NaN, Infinity, -Infinity])(
    "rejects invalid input %s before persistence",
    (value) => {
      expect(() =>
        validateCreateTransaction(transaction([value, -1])),
      ).toThrow();
      if (!Number.isFinite(value)) {
        expect(() =>
          buildTransactionCreateData(transaction([value, -1])),
        ).toThrow();
      }
    },
  );
});
