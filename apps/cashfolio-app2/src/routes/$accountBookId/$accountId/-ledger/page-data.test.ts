import { createAppI18n } from "@/i18n";
import { describe, expect, test } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import { createAccountOptions } from "@/shared/accounts/account-options";
import {
  createLedgerBalanceFormatter,
  deriveSimpleTransactionEditState,
  getLedgerAccountKindBadgeProps,
  getUnitLabel,
} from "./page-data";

const t = createAppI18n("en").getFixedT(null, "transactions");

describe("getLedgerAccountKindBadgeProps", () => {
  test.each([
    [
      { type: AccountType.BALANCE, equityAccountSubtype: null },
      { label: "Account", color: "gray", variant: "light" },
    ],
    [
      { type: AccountType.BALANCE, equityAccountSubtype: null },
      { label: "Account", color: "gray", variant: "light" },
    ],
    [
      {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.INCOME,
      },
      { label: "Income Category", color: "green", variant: "filled" },
    ],
    [
      {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.EXPENSE,
      },
      { label: "Expense Category", color: "red", variant: "filled" },
    ],
    [
      {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
      },
      { label: "System-Managed Category", color: "yellow", variant: "light" },
    ],
    [
      {
        type: AccountType.EQUITY,
        equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
      },
      { label: "System Account", color: "yellow", variant: "light" },
    ],
    [
      { type: AccountType.EQUITY, equityAccountSubtype: null },
      { label: "Accounts", color: "gray", variant: "light" },
    ],
  ] as const)("maps %j to %j", (account, badgeProps) => {
    expect(getLedgerAccountKindBadgeProps(t, account)).toEqual(badgeProps);
  });
});

describe("getUnitLabel", () => {
  test("returns security symbol for security units", () => {
    expect(
      getUnitLabel({
        unit: Unit.SECURITY,
        currency: null,
        cryptocurrency: null,
        symbol: "VWCE",
        tradeCurrency: "USD",
      }),
    ).toBe("VWCE");
  });
});

describe("createAccountOptions", () => {
  test("uses simple account labels and server-provided group path segments for tree paths", () => {
    const [option] = createAccountOptions(
      [
        {
          id: "account-checking",
          name: "Checking",
          groupPathSegments: ["Assets", "Cash / Bank", "Daily"],
          groupPathOrder: [
            { id: "assets", sortOrder: 1 },
            { id: "cash", sortOrder: 3 },
            { id: "daily", sortOrder: null },
          ],
          sortOrder: 2,
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          type: AccountType.BALANCE,
          equityAccountSubtype: null,
        },
      ],
      () => true,
      createAppI18n("de").getFixedT("de", "transactions"),
    );

    expect(option?.label).toBe("Checking");
    expect(option?.treePath).toEqual([
      "Konten",
      "Assets",
      "Cash / Bank",
      "Daily",
    ]);
  });
});

describe("deriveSimpleTransactionEditState", () => {
  test("requires split editing for small amount differences", () => {
    const fields = { date: "2026-01-10", unit: Unit.CURRENCY, currency: "CHF" };
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          { ...fields, account: "cash", debit: "1" },
          { ...fields, account: "other", credit: "0.9999" },
        ],
      },
    });
    expect(result).toMatchObject({
      eligible: false,
      initialValues: null,
    });
  });

  test("only allows simple editing when each pricing currency is preserved", () => {
    const fields = { date: "2026-01-10", unit: Unit.SECURITY, symbol: "AAPL" };
    function edit(tradeCurrency?: string, defaultCurrency = "CHF") {
      return deriveSimpleTransactionEditState({
        currentAccountId: "first",
        accounts: [
          {
            ...fields,
            value: "first",
            label: "First",
            type: AccountType.BALANCE,
            tradeCurrency: "USD",
          },
          {
            ...fields,
            value: "other",
            label: "Other",
            type: AccountType.BALANCE,
            tradeCurrency: defaultCurrency,
          },
        ],
        transaction: {
          bookings: [
            { ...fields, account: "first", tradeCurrency: "USD", debit: "1" },
            { ...fields, account: "other", tradeCurrency, credit: "1" },
          ],
        },
      });
    }
    expect(edit("CHF").eligible).toBe(true);
    expect(edit("CHF", "USD").eligible).toBe(false);
    expect(edit("USD", "CHF").eligible).toBe(false);
    expect(edit().disabledReason).toBe(
      "Simple edit requires complete booking unit data.",
    );
  });

  test("returns simple initial values for an eligible transaction", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        description: "Groceries",
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: undefined,
            credit: "42",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "42",
            credit: undefined,
          },
        ],
      },
    });

    expect(result.eligible).toBe(true);
    if (!result.eligible) return;

    expect(result.initialValues.counterAccountId).toBe("expense");
    expect(result.initialValues.amount).toBe("42");
    expect(result.initialValues.direction).toBe("CREDIT");
    expect(result.initialValues.description).toBe("Groceries");
    expect(result.initialValues.date.getFullYear()).toBe(2026);
    expect(result.initialValues.date.getMonth()).toBe(0);
    expect(result.initialValues.date.getDate()).toBe(10);
  });

  test("rejects transactions with more than two bookings", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "7",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "savings",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "3",
          },
        ],
      },
    });

    expect(result.eligible).toBe(false);
    if (result.eligible) return;
    expect(result.disabledReason).toContain("exactly two bookings");
  });

  test("rejects transactions with different booking dates", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
          {
            date: "2026-01-11T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "10",
          },
        ],
      },
    });

    expect(result.eligible).toBe(false);
    if (result.eligible) return;
    expect(result.disabledReason).toContain("same date");
  });

  test("rejects transactions with booking descriptions", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "Cash leg",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "10",
          },
        ],
      },
    });

    expect(result.eligible).toBe(false);
    if (result.eligible) return;
    expect(result.disabledReason).toContain("booking descriptions");
  });

  test("rejects transactions when booking amounts differ", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "10",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "9",
          },
        ],
      },
    });

    expect(result.eligible).toBe(false);
    if (result.eligible) return;
    expect(result.disabledReason).toContain("matching amounts");
  });

  test("rejects transactions when booking sides are not opposite", () => {
    const result = deriveSimpleTransactionEditState({
      currentAccountId: "cash",
      transaction: {
        bookings: [
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "cash",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "10",
          },
          {
            date: "2026-01-10T00:00:00.000Z",
            account: "expense",
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "10",
          },
        ],
      },
    });

    expect(result.eligible).toBe(false);
    if (result.eligible) return;
    expect(result.disabledReason).toContain("one debit and one credit");
  });
});

describe("createLedgerBalanceFormatter", () => {
  test("formats currency balances with en-CH currency formatting", () => {
    const formatBalance = createLedgerBalanceFormatter({
      unit: Unit.CURRENCY,
      currency: "CHF",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
    });

    const formatted = formatBalance(1234.5);
    const normalized = formatted.replace(/\s+/g, " ");

    expect(normalized).toMatch(/^CHF 1[\u2019',\s]234\.50$/);
  });

  test("formats non-currency balances with a unit label", () => {
    const formatBalance = createLedgerBalanceFormatter({
      unit: Unit.CRYPTOCURRENCY,
      currency: null,
      cryptocurrency: "BTC",
      symbol: null,
      tradeCurrency: null,
    });

    expect(formatBalance(123)).toContain("BTC");
  });
});
