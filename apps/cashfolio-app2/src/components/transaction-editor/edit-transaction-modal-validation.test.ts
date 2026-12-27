import { createAppI18n } from "@/i18n";
import { describe, expect, test } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../.prisma-client/enums";
import { GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE } from "../../shared/transactions/gain-loss-transaction-invariant";
import {
  validateEditTransactionBookingsRoot,
  validateEditTransactionDate,
} from "./edit-transaction-modal-validation";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { BookingValues } from "./edit-transaction-modal-types";

const t = createAppI18n("en").getFixedT("en", "transactions");

function account(
  value: string,
  type: AccountType,
  equityAccountSubtype: EquityAccountSubtype | null,
): AccountOption {
  return {
    value,
    label: value,
    unit: Unit.CURRENCY,
    currency: "CHF",
    type,
    equityAccountSubtype,
  };
}

function rootValidation(bookings: BookingValues[], accounts: AccountOption[]) {
  return validateEditTransactionBookingsRoot({
    t,
    locale: "en-CH",
    bookings,
    accounts,
    thousandSeparator: "'",
    decimalSeparator: ".",
  });
}

describe("validateEditTransactionBookingsRoot", () => {
  test("allows an empty draft while choosing accounts and requires amounts on completed rows", () => {
    const accounts = ["cash", "other"].map((id) =>
      account(id, AccountType.BALANCE, null),
    );
    const cash = {
      key: "a",
      account: "cash",
      unit: Unit.CURRENCY,
      currency: "CHF",
    };
    expect(rootValidation([cash, { key: "b" }], accounts)).toBeNull();
    expect(
      rootValidation([cash, { ...cash, key: "b", account: "other" }], accounts),
    ).toBe(t("invalidAmount"));
  });
  test("identifies incomplete units before treating a split as mixed", () => {
    const accounts = ["cash", "other"].map((id) =>
      account(id, AccountType.BALANCE, null),
    );
    const cash = {
      key: "a",
      account: "cash",
      unit: Unit.CURRENCY,
      currency: "CHF",
      debit: "100",
    };
    const other = { key: "b", account: "other", credit: "50" };
    expect(
      rootValidation(
        [
          cash,
          { ...other, unit: Unit.SECURITY, symbol: "AAPL", tradeCurrency: " " },
        ],
        accounts,
      ),
    ).toBe(t("bookingIssue", { number: 2, message: t("securityRequired") }));
    expect(
      rootValidation(
        [cash, { ...other, unit: Unit.CURRENCY, currency: "USD" }],
        accounts,
      ),
    ).toBe(t("bookingIssue", { number: 2, message: t("accountMismatch") }));
    expect(
      rootValidation([cash, { ...other, unit: Unit.CRYPTOCURRENCY }], accounts),
    ).toBe(t("bookingIssue", { number: 2, message: t("cryptoRequired") }));
  });

  test("ignores missing units for unit comparison but includes their amounts", () => {
    const incomplete = { key: "draft", credit: "9" };
    const debit = {
      key: "cash",
      unit: Unit.CURRENCY,
      currency: "CHF",
      debit: "10",
    };
    expect(rootValidation([incomplete], [])).toBeNull();
    expect(rootValidation([debit, incomplete], [])).toBe(
      "Transaction is not balanced; debits and credits differ by 1.",
    );
    expect(
      rootValidation(
        [debit, { ...incomplete, unit: Unit.CURRENCY, currency: "EUR" }],
        [],
      ),
    ).toBeNull();
  });

  test("requires correcting an unavailable selected account without clearing the draft", () => {
    const bookings = [
      {
        key: "draft",
        account: "removed",
        debit: "10",
        unit: Unit.CURRENCY,
        currency: "CHF",
      },
    ];
    expect(rootValidation(bookings, [])).toBe(
      "A selected account is no longer available. Choose another account.",
    );
    expect(bookings[0].account).toBe("removed");
  });
  test("allows valid gain/loss two-booking transaction", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "gain-loss",
          unit: Unit.CURRENCY,
          currency: "CHF",
          credit: "100",
        },
        {
          key: "2",
          account: "asset",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "100",
        },
      ],
      [
        account(
          "gain-loss",
          AccountType.EQUITY,
          EquityAccountSubtype.GAIN_LOSS,
        ),
        account("asset", AccountType.BALANCE, null),
      ],
    );

    expect(result).toBeNull();
  });

  test("rejects invalid gain/loss composition", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "gain-loss",
          unit: Unit.CURRENCY,
          currency: "CHF",
          credit: "100",
        },
        {
          key: "2",
          account: "equity-other",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "100",
        },
      ],
      [
        account(
          "gain-loss",
          AccountType.EQUITY,
          EquityAccountSubtype.GAIN_LOSS,
        ),
        account("equity-other", AccountType.EQUITY, null),
      ],
    );

    expect(result).toBe(GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE);
  });

  test("keeps existing income sign validation behavior", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "income",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "50",
        },
      ],
      [account("income", AccountType.EQUITY, EquityAccountSubtype.INCOME)],
    );

    expect(result).toBe("Income categories cannot have debit entries.");
  });

  test("returns balance error when single-unit split is unbalanced", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "asset-1",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "100",
        },
        {
          key: "2",
          account: "asset-2",
          unit: Unit.CURRENCY,
          currency: "CHF",
          credit: "90",
        },
      ],
      [
        account("asset-1", AccountType.BALANCE, null),
        account("asset-2", AccountType.BALANCE, null),
      ],
    );

    expect(result).toContain("Transaction is not balanced");
  });

  test.each(["0", "9".repeat(36), "0." + "1".repeat(31)])(
    "rejects invalid amounts before mixed-unit handling: %s",
    (credit) => {
      expect(
        rootValidation(
          [
            { key: "a", unit: Unit.CURRENCY, currency: "CHF", debit: "1" },
            { key: "b", unit: Unit.CURRENCY, currency: "USD", credit },
          ],
          [],
        ),
      ).toBe(t("invalidAmount"));
    },
  );

  test("formats balance difference without floating-point artifacts", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "asset-1",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "0.4",
        },
        {
          key: "2",
          account: "asset-2",
          unit: Unit.CURRENCY,
          currency: "CHF",
          credit: "0.1",
        },
      ],
      [
        account("asset-1", AccountType.BALANCE, null),
        account("asset-2", AccountType.BALANCE, null),
      ],
    );

    expect(result).toContain("0.3");
    expect(result).not.toContain("0.300000000000");
  });

  test("treats 0.1 + 0.2 and 0.3 as balanced with strict decimal equality", () => {
    const result = rootValidation(
      [
        {
          key: "1",
          account: "asset-1",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "0.1",
        },
        {
          key: "2",
          account: "asset-2",
          unit: Unit.CURRENCY,
          currency: "CHF",
          debit: "0.2",
        },
        {
          key: "3",
          account: "asset-3",
          unit: Unit.CURRENCY,
          currency: "CHF",
          credit: "0.3",
        },
      ],
      [
        account("asset-1", AccountType.BALANCE, null),
        account("asset-2", AccountType.BALANCE, null),
        account("asset-3", AccountType.BALANCE, null),
      ],
    );

    expect(result).toBeNull();
  });
});

describe("split transaction date validation", () => {
  test.each([
    [undefined, "Date is required"],
    [null, "Date is required"],
    ["", "Date is required"],
    ["invalid", "Date is invalid"],
    ["2026-01-03", "Date cannot be before account book start date (1/4/2026)."],
    ["2026-01-04", null],
    ["2026-02-01", null],
  ])("validates %s at the account book boundary", (value, expected) => {
    expect(
      validateEditTransactionDate({
        t,
        value,
        accountBookStartDay: new Date("2026-01-04T00:00:00.000Z"),
        locale: "en-US",
      }),
    ).toBe(expected);
  });
  test("uses the active locale for input and the start-date error label", () => {
    expect(
      validateEditTransactionDate({
        t,
        value: "03.01.2026",
        accountBookStartDay: new Date("2026-01-04T00:00:00.000Z"),
        locale: "de-CH",
      }),
    ).toBe("Date cannot be before account book start date (4.1.2026).");
  });
});

test("explains a booking imbalance in German using the selected regional format", () => {
  const args = {
    t: createAppI18n("de").getFixedT("de", "transactions"),
    locale: "en-CH",
    accounts: [
      account("a", AccountType.BALANCE, null),
      account("b", AccountType.BALANCE, null),
    ],
    bookings: [
      {
        key: "1",
        account: "a",
        unit: Unit.CURRENCY,
        currency: "CHF",
        debit: "52.75",
      },
      {
        key: "2",
        account: "b",
        unit: Unit.CURRENCY,
        currency: "CHF",
        credit: "10.25",
      },
    ],
    thousandSeparator: "’",
    decimalSeparator: ".",
  };
  expect(validateEditTransactionBookingsRoot(args)).toBe(
    "Die Transaktion ist nicht ausgeglichen. Soll und Haben weichen um 42.5 voneinander ab.",
  );
  args.bookings[1].credit = "52.75";
  expect(validateEditTransactionBookingsRoot(args)).toBeNull();
});
