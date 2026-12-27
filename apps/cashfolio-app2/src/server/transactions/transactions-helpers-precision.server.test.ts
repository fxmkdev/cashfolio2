import { bookingSides } from "@/shared/transactions/booking-amount";
import { withTransactionIssue } from "./transaction-error.test-support";
import { createAppI18n } from "@/i18n";
import { describe, expect, test } from "vitest";
import { AccountType, Unit } from "../../.prisma-client/enums";
import {
  buildTransactionCreateData,
  validateCreateTransaction,
} from "./transactions-helpers.server.test-support";
describe("exact monetary transaction validation", () => {
  function transaction(values: string[]) {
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

  const large = "1" + "0".repeat(30);
  const tiny = "0.000000000001";
  const max = "9".repeat(35) + "." + "9".repeat(30);
  const min = "0." + "0".repeat(29) + "1";
  test.each([
    { values: ["0.1", "0.2", "-0.3"], balanced: true },
    { values: ["1", "-0.9999"], balanced: false },
    { values: ["1", "-0.999999999"], balanced: false },
    { values: [large, tiny, `-${large}`], balanced: false },
    { values: [large, `-${large}`, tiny], balanced: false },
    { values: [max, min, `-${max}`, `-${min}`], balanced: true },
  ])(
    "checks the same exact balance in split and server for $values",
    async ({ values, balanced }) => {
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
          ...bookingSides(booking.value),
        })),
        accounts: input.bookings.map((booking) => ({
          value: booking.accountId,
          label: booking.accountId,
          type: AccountType.BALANCE,
          unit: booking.unit,
          currency: booking.currency,
        })),
        thousandSeparator: "'",
        decimalSeparator: ".",
      });
      expect(uiError === null).toBe(balanced);
      if (!balanced && values.includes(tiny)) expect(uiError).toContain(tiny);
      if (balanced) {
        expect(() => validateCreateTransaction(input)).not.toThrow();
      } else {
        expect(() => validateCreateTransaction(input)).toThrow(
          withTransactionIssue({ reason: "zeroSum" }),
        );
      }
    },
  );

  test.each([min, max, "9007199254740993"])("persists %s exactly", (value) => {
    const values = [value, `-${value}`];
    const data = buildTransactionCreateData(
      validateCreateTransaction(transaction(values)),
    );
    expect(data.bookings.create.map((b) => b.value)).toEqual(values);
  });

  test.each([
    "0",
    "NaN",
    "Infinity",
    "-Infinity",
    "1" + "0".repeat(35),
    "0." + "0".repeat(30) + "1",
  ])("rejects invalid input %s even with mixed units", (value) => {
    const input = transaction([value, "-1"]);
    input.bookings[1].currency = "USD";
    expect(() => validateCreateTransaction(input)).toThrow(
      withTransactionIssue({
        reason: value === "0" ? "nonzero" : "invalidAmount",
        booking: 1,
      }),
    );
  });
});
