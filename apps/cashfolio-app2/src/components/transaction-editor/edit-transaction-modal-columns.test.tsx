import { createAppI18n } from "@/i18n";
import { describe, expect, test } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../.prisma-client/enums";
import {
  ACCOUNT_TREE_SELECT_COLUMN,
  columnTypes,
  FORMATTED_NUMERIC_COLUMN,
  SELECT_COLUMN,
} from "../grid/column-types";
import {
  createEditTransactionColumnDefs,
  hasMixedUnits,
} from "./edit-transaction-modal-columns";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { BookingValues } from "./edit-transaction-modal-types";

const t = createAppI18n("en").getFixedT("en", "transactions");

const accounts: AccountOption[] = [
  {
    value: "account-checking",
    label: "Checking",
    treePath: ["Asset", "Cash"],
    type: AccountType.BALANCE,
    unit: Unit.CURRENCY,
    currency: "CHF",
  },
];

describe("createEditTransactionColumnDefs", () => {
  test.each([EquityAccountSubtype.INCOME, EquityAccountSubtype.EXPENSE])(
    "keeps unit metadata editable for a %s category",
    (equityAccountSubtype) => {
      const category: AccountOption = {
        value: "category",
        label: "Category",
        type: AccountType.EQUITY,
        equityAccountSubtype,
        unit: null,
      };
      const columnDefs = createEditTransactionColumnDefs({
        t,
        accounts: [...accounts, category],
        isSubmitting: false,
        accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
      });
      const unitColumn = columnDefs.find((column) => column.field === "unit");
      const currencyColumn = columnDefs.find(
        (column) => column.colId === "ccy",
      );
      const symbolColumn = columnDefs.find(
        (column) => column.field === "symbol",
      );

      for (const column of [unitColumn, currencyColumn, symbolColumn]) {
        if (typeof column?.editable !== "function") {
          throw new Error("Expected conditional unit/currency editability");
        }
        expect(
          column.editable({
            data: {
              key: "category-booking",
              account: category.value,
              unit: Unit.SECURITY,
              symbol: "AAPL",
              tradeCurrency: "EUR",
            },
          } as never),
        ).toBe(true);
        expect(
          column.editable({
            data: {
              key: "account-booking",
              account: "account-checking",
              unit: Unit.SECURITY,
              symbol: "AAPL",
              tradeCurrency: "CHF",
            },
          } as never),
        ).toBe(false);
      }
    },
  );

  test("keeps the same debit and credit aggregator when rebuilding columns during an edit", () => {
    const totals = () =>
      createEditTransactionColumnDefs({
        t,
        accounts,
        isSubmitting: false,
        accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
      })
        .filter(({ field }) => field === "debit" || field === "credit")
        .map(({ aggFunc }) => aggFunc);
    const [debit, credit] = totals();
    expect(debit).toBeTypeOf("function");
    expect(credit).toBe(debit);
    const [nextDebit, nextCredit] = totals();
    expect(nextDebit).toBe(debit);
    expect(nextCredit).toBe(credit);
  });

  test("shows full fractional COP precision in debit and credit entry columns", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    });
    const formatter = columnTypes?.[FORMATTED_NUMERIC_COLUMN]?.valueFormatter;
    if (typeof formatter !== "function") {
      throw new Error("Expected a numeric value formatter");
    }

    for (const field of ["debit", "credit"]) {
      const colDef = columnDefs.find((column) => column.field === field);
      expect(colDef?.context?.formattedNumeric?.formattedNumericMode).toBe(
        "entry",
      );
      expect(
        formatter({
          value: "1234.5678",
          data: { unit: Unit.CURRENCY, currency: "COP" },
          colDef,
          context: { userLocale: "en-CH" },
        } as never),
      ).toBe("1'234.5678");
      const aggregate = colDef?.aggFunc;
      if (typeof aggregate !== "function")
        throw new Error("Missing booking total");
      expect(
        aggregate({
          values: [
            "9007199254740993",
            undefined,
            "0.000000000000000000000000000001",
          ],
        } as never),
      ).toBe("9007199254740993.000000000000000000000000000001");
    }
  });

  test("translates a missing account without changing valid account names", () => {
    const colDef = createEditTransactionColumnDefs({
      t: createAppI18n("de").getFixedT(null, "transactions"),
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    }).find((column) => column.field === "account");
    const format = columnTypes?.[ACCOUNT_TREE_SELECT_COLUMN]?.valueFormatter;
    if (typeof format !== "function")
      throw new Error("Missing account formatter");
    expect(format({ colDef, value: "account-checking" } as never)).toBe(
      "Checking",
    );
    expect(format({ colDef, value: "removed" } as never)).toBe(
      "removed (nicht mehr verfügbar)",
    );
    expect(format({ colDef, value: "" } as never)).toBe("");
  });

  test("uses TreeSelect only for the booking account column", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
      unitUsage: { currencies: ["CHF"], cryptocurrencies: ["BTC"] },
    });

    expect(columnDefs.find((column) => column.field === "account")?.type).toBe(
      ACCOUNT_TREE_SELECT_COLUMN,
    );
    expect(columnDefs.find((column) => column.field === "unit")?.type).toBe(
      SELECT_COLUMN,
    );
    expect(columnDefs.find((column) => column.colId === "ccy")?.type).toBe(
      SELECT_COLUMN,
    );
  });

  test("uses grouped account-book unit options for the currency column editor", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
      unitUsage: { currencies: ["CHF", "USD"], cryptocurrencies: ["BTC"] },
    });
    const currencyColumn = columnDefs.find((column) => column.colId === "ccy");

    const currencyEditorParams = currencyColumn?.cellEditorParams?.({
      data: { key: "row-1", unit: Unit.CURRENCY, currency: "CHF" },
    });
    expect(currencyEditorParams?.options[0]).toEqual({
      group: "Used",
      items: [
        { value: "CHF", label: "CHF" },
        { value: "USD", label: "USD" },
      ],
    });

    const cryptocurrencyEditorParams = currencyColumn?.cellEditorParams?.({
      data: {
        key: "row-2",
        unit: Unit.CRYPTOCURRENCY,
        cryptocurrency: "BTC",
      },
    });
    expect(cryptocurrencyEditorParams?.options[0]).toEqual({
      group: "Used",
      items: [{ value: "BTC", label: "BTC" }],
    });
  });

  test("detects same-unit transaction footers as numeric totals", () => {
    expect(
      hasMixedUnits({
        bookings: [
          {
            key: "row-1",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
          {
            key: "row-2",
            unit: Unit.CURRENCY,
            currency: "CHF",
            credit: "20",
          },
        ],
      }),
    ).toBe(false);
  });

  test("detects mixed units across debit and credit as a mixed transaction footer", () => {
    expect(
      hasMixedUnits({
        bookings: [
          {
            key: "row-1",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
          {
            key: "row-2",
            unit: Unit.CURRENCY,
            currency: "USD",
            credit: "20",
          },
        ],
      }),
    ).toBe(true);
  });

  test("detects debit-side-only and credit-side-only mixed units as mixed transaction footers", () => {
    const mixedDebitBookings: BookingValues[] = [
      { key: "row-1", unit: Unit.CURRENCY, currency: "CHF", debit: "10" },
      { key: "row-2", unit: Unit.CURRENCY, currency: "USD", debit: "20" },
    ];
    const mixedCreditBookings: BookingValues[] = [
      { key: "row-1", unit: Unit.CURRENCY, currency: "CHF", credit: "10" },
      { key: "row-2", unit: Unit.CURRENCY, currency: "USD", credit: "20" },
    ];

    expect(hasMixedUnits({ bookings: mixedDebitBookings })).toBe(true);
    expect(hasMixedUnits({ bookings: mixedCreditBookings })).toBe(true);
  });

  test("treats matching displayed currency with different unit identities as mixed", () => {
    expect(
      hasMixedUnits({
        bookings: [
          {
            key: "row-1",
            unit: Unit.CURRENCY,
            currency: "USD",
            debit: "10",
          },
          {
            key: "row-2",
            unit: Unit.SECURITY,
            symbol: "AAPL",
            tradeCurrency: "USD",
            debit: "1",
          },
        ],
      }),
    ).toBe(true);
  });

  test("ignores rows without debit or credit amounts", () => {
    expect(
      hasMixedUnits({
        bookings: [
          {
            key: "row-1",
            unit: Unit.CURRENCY,
            currency: "USD",
          },
          {
            key: "row-2",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
        ],
      }),
    ).toBe(false);
  });

  test("treats amount rows with missing unit identity as mixed", () => {
    expect(
      hasMixedUnits({
        bookings: [
          {
            key: "row-1",
            unit: Unit.CURRENCY,
            debit: "0",
          },
          {
            key: "row-2",
            unit: Unit.CURRENCY,
            currency: "CHF",
            debit: "10",
          },
        ],
      }),
    ).toBe(true);
  });

  test("uses one merged mixed marker only for mixed pinned transaction footers", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    });
    const debitColumn = columnDefs.find((column) => column.field === "debit");
    const creditColumn = columnDefs.find((column) => column.field === "credit");
    const mixedBookings: BookingValues[] = [
      {
        key: "row-1",
        unit: Unit.CURRENCY,
        currency: "CHF",
        debit: "10",
      },
      {
        key: "row-2",
        unit: Unit.CURRENCY,
        currency: "USD",
        debit: "20",
      },
    ];
    const sameUnitBookings: BookingValues[] = [
      {
        key: "row-1",
        unit: Unit.CURRENCY,
        currency: "CHF",
        debit: "10",
      },
      {
        key: "row-2",
        unit: Unit.CURRENCY,
        currency: "CHF",
        debit: "20",
      },
    ];

    const mixedRenderer = debitColumn?.cellRendererSelector?.({
      context: { form: { values: { bookings: mixedBookings } } },
      node: { rowPinned: "bottom" },
    } as never);
    expect(mixedRenderer?.component()).toBe("Multiple Units");

    expect(creditColumn?.cellRendererSelector).toBeUndefined();

    expect(
      debitColumn?.cellRendererSelector?.({
        context: { form: { values: { bookings: sameUnitBookings } } },
        node: { rowPinned: "bottom" },
      } as never),
    ).toBeUndefined();

    expect(
      debitColumn?.cellRendererSelector?.({
        context: { form: { values: { bookings: mixedBookings } } },
        node: { rowPinned: undefined },
      } as never),
    ).toBeUndefined();
  });

  test("prevents moving the debit and credit columns", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    });

    expect(
      columnDefs.find((column) => column.field === "debit")?.suppressMovable,
    ).toBe(true);
    expect(
      columnDefs.find((column) => column.field === "credit")?.suppressMovable,
    ).toBe(true);
  });

  test("spans the debit footer across debit and credit only for mixed transaction footers", () => {
    const columnDefs = createEditTransactionColumnDefs({
      t,
      accounts,
      isSubmitting: false,
      accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    });
    const debitColumn = columnDefs.find((column) => column.field === "debit");
    const mixedBookings: BookingValues[] = [
      { key: "row-1", unit: Unit.CURRENCY, currency: "CHF", debit: "10" },
      { key: "row-2", unit: Unit.CURRENCY, currency: "USD", credit: "20" },
    ];
    const sameUnitBookings: BookingValues[] = [
      { key: "row-1", unit: Unit.CURRENCY, currency: "CHF", debit: "10" },
      { key: "row-2", unit: Unit.CURRENCY, currency: "CHF", credit: "20" },
    ];

    expect(
      debitColumn?.colSpan?.({
        context: { form: { values: { bookings: mixedBookings } } },
        node: { rowPinned: "bottom" },
      } as never),
    ).toBe(2);

    expect(
      debitColumn?.colSpan?.({
        context: { form: { values: { bookings: sameUnitBookings } } },
        node: { rowPinned: "bottom" },
      } as never),
    ).toBe(1);

    expect(
      debitColumn?.colSpan?.({
        context: { form: { values: { bookings: mixedBookings } } },
        node: { rowPinned: undefined },
      } as never),
    ).toBe(1);
  });
});
