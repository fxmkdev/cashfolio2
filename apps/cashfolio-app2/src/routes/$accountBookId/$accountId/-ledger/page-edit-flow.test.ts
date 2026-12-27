import { describe, expect, test } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import {
  createSplitInitialValuesFromSimpleDraft,
  createEditTransactionPatchFromSimpleDraft,
  createUpdateTransactionPayloadFromSimpleValues,
} from "./page-edit-flow";

describe("createSplitInitialValuesFromSimpleDraft", () => {
  const allAccountOptions = [
    {
      label: "Main Cash",
      value: "account-current",
      unit: Unit.CURRENCY,
      currency: "CHF",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
    },
    {
      label: "Groceries",
      value: "account-counter",
      unit: null,
      currency: null,
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    },
    {
      label: "Savings",
      value: "account-savings",
      unit: Unit.CURRENCY,
      currency: "CHF",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
    },
  ];

  const currentAccount = {
    id: "account-current",
    unit: Unit.CURRENCY,
    currency: "CHF",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
  };

  test.each([
    { amount: undefined, direction: "DEBIT" },
    { amount: "", direction: "CREDIT" },
    { amount: "12.5", direction: "DEBIT" },
    { amount: "12.5", direction: "CREDIT" },
  ] as const)(
    "keeps the counter booking empty for amount $amount and direction $direction",
    ({ amount, direction }) => {
      const result = createSplitInitialValuesFromSimpleDraft({
        draft: {
          date: new Date("2026-01-11T00:00:00.000Z"),
          description: "Draft transaction",
          counterAccountId: "",
          amount,
          direction,
        },
        fallback: {
          date: new Date("2026-01-10T00:00:00.000Z"),
          description: "",
          counterAccountId: "account-counter",
          amount: "",
          direction: "DEBIT",
        },
        allAccountOptions,
        currentAccount,
      });

      const expectedAmount = amount || undefined;
      const isDebit = direction === "DEBIT";
      expect(result).toEqual({
        description: "Draft transaction",
        bookings: [
          {
            date: "2026-01-11T00:00:00.000Z",
            account: "account-current",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: isDebit ? expectedAmount : undefined,
            credit: isDebit ? undefined : expectedAmount,
          },
          {
            date: "2026-01-11T00:00:00.000Z",
            account: "",
            description: "",
            debit: isDebit ? undefined : expectedAmount,
            credit: isDebit ? expectedAmount : undefined,
          },
        ],
      });
    },
  );

  test("keeps split debit/credit empty when simple draft amount is missing", () => {
    const result = createSplitInitialValuesFromSimpleDraft({
      draft: {
        date: null,
        description: "",
        counterAccountId: "account-counter",
        amount: undefined,
        direction: "DEBIT",
      },
      fallback: {
        date: new Date("2026-01-10T00:00:00.000Z"),
        description: "",
        counterAccountId: "account-counter",
        amount: "",
        direction: "DEBIT",
      },
      allAccountOptions,
      currentAccount,
    });

    expect(result.bookings).toHaveLength(2);
    expect(result.bookings?.[0]?.debit).toBeUndefined();
    expect(result.bookings?.[0]?.credit).toBeUndefined();
    expect(result.bookings?.[1]?.debit).toBeUndefined();
    expect(result.bookings?.[1]?.credit).toBeUndefined();
  });

  test.each([
    "12.5",
    "9007199254740993",
    "9".repeat(35) + "." + "9".repeat(30),
  ])(
    "keeps the exact simple draft amount %s in split debit/credit rows",
    (amount) => {
      const result = createSplitInitialValuesFromSimpleDraft({
        draft: {
          date: new Date("2026-01-11T00:00:00.000Z"),
          description: "Lunch",
          counterAccountId: "account-counter",
          amount,
          direction: "CREDIT",
        },
        fallback: {
          date: new Date("2026-01-10T00:00:00.000Z"),
          description: "",
          counterAccountId: "account-counter",
          amount: "",
          direction: "DEBIT",
        },
        allAccountOptions,
        currentAccount,
      });

      expect(result.bookings).toHaveLength(2);
      expect(result.bookings?.[0]?.debit).toBeUndefined();
      expect(result.bookings?.[0]?.credit).toBe(amount);
      expect(result.bookings?.[1]?.debit).toBe(amount);
      expect(result.bookings?.[1]?.credit).toBeUndefined();
    },
  );

  test.each(["account-savings", "account-counter"])(
    "keeps the explicit counter selection %s and its booking unit",
    (counterAccountId) => {
      const result = createSplitInitialValuesFromSimpleDraft({
        draft: {
          date: new Date("2026-01-11T00:00:00.000Z"),
          description: "Selected counter account",
          counterAccountId,
          amount: "10",
          direction: "CREDIT",
        },
        fallback: {
          date: new Date("2026-01-10T00:00:00.000Z"),
          description: "",
          counterAccountId: "",
          amount: "",
          direction: "DEBIT",
        },
        allAccountOptions,
        currentAccount,
      });

      expect(result.bookings?.[1]).toMatchObject({
        account: counterAccountId,
        unit: Unit.CURRENCY,
        currency: "CHF",
        debit: "10",
        credit: undefined,
      });
    },
  );
});

test("preserves both security pricing currencies across a refresh, save and switch to split", () => {
  const security = { unit: Unit.SECURITY, symbol: "AAPL" };
  const originalBookings = [
    { ...security, account: "other", tradeCurrency: "CHF" },
    { ...security, account: "main", tradeCurrency: "USD" },
  ];
  const context = {
    originalBookings,
    currentAccount: { ...security, id: "main", tradeCurrency: "EUR" },
    allAccountOptions: [
      {
        ...security,
        value: "other",
        label: "Other",
        type: AccountType.BALANCE,
        tradeCurrency: "GBP",
      },
      {
        ...security,
        value: "new",
        label: "New",
        type: AccountType.BALANCE,
        tradeCurrency: "JPY",
      },
    ],
  };
  const values = {
    date: "2026-01-10T00:00:00.000Z",
    description: "Edited description",
    amount: "1.000000000000000000000000000001",
    counterAccountId: "other",
    direction: "DEBIT" as const,
  };
  const saved = createUpdateTransactionPayloadFromSimpleValues({
    ...context,
    values,
  });
  const split = createEditTransactionPatchFromSimpleDraft({
    ...context,
    transactionId: "tx",
    draft: values,
    fallback: { ...values, date: new Date(values.date) },
  });
  for (const { bookings } of [saved, split]) {
    expect(bookings.map((b) => b.tradeCurrency)).toEqual(["USD", "CHF"]);
  }
  expect(split.bookings[0].debit).toBe(values.amount);
  const changed = createUpdateTransactionPayloadFromSimpleValues({
    ...context,
    values: { ...values, counterAccountId: "new" },
  });
  expect(changed.bookings[1].tradeCurrency).toBe("JPY");
});
