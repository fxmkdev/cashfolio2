import type { MoneyInput } from "../shared/money";
import { toMoney } from "../shared/money";
import { describe, expect, test } from "vitest";
import { AccountType, Unit } from "../.prisma-client/enums";
import { deriveLedgerPresentationData } from "./ledger-derivation";

function createAccount(args: { type: AccountType }) {
  return {
    type: args.type,
    equityAccountSubtype: null,
    unit: Unit.CURRENCY as Unit | null,
    currency: "CHF",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
  };
}

function createBookings(
  entries: Array<{
    date: Date;
    value: MoneyInput;
    valueInReferenceCurrency?: MoneyInput | null;
  }>,
) {
  return entries.map((entry, index) => ({
    id: `booking-${index + 1}`,
    date: new Date(entry.date.getTime()),
    description: "",
    value: toMoney(entry.value),
    valueInReferenceCurrency:
      (entry.valueInReferenceCurrency === undefined
        ? entry.value
        : entry.valueInReferenceCurrency) == null
        ? null
        : toMoney(
            (entry.valueInReferenceCurrency === undefined
              ? entry.value
              : entry.valueInReferenceCurrency)!,
          ),
    unit: Unit.CURRENCY as Unit | null,
    currency: "CHF",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    transactionId: `transaction-${index + 1}`,
    transactionDescription: "",
    counterpartyAccounts: [],
    isOpeningBalancesTransaction: false,
  }));
}

function utcDate(
  year: number,
  monthIndex: number,
  day: number,
  hour: number = 0,
): Date {
  return new Date(Date.UTC(year, monthIndex, day, hour, 0, 0, 0));
}

describe("deriveLedgerPresentationData", () => {
  test("preserves tiny residuals through carry-over and cancellation at full booking precision", () => {
    const date = utcDate(2026, 0, 1);
    const large = "12345678901234567890123456789012345";
    const fraction = "0.000000000000000000000000000001";
    const { rows } = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.BALANCE }),
      bookings: createBookings([
        { date, value: large },
        { date, value: "-" + large },
        { date, value: "-" + fraction },
      ]),
      hasPeriodFilter: true,
      hasBookingsBeforePeriod: true,
      balanceBeforePeriodRaw: toMoney(fraction),
    });
    expect(rows.map((row) => row.exactBalance)).toEqual([
      "0",
      fraction,
      large + fraction.slice(1),
      fraction,
    ]);
    expect(rows[0]?.exactAmount).toBe(fraction);
  });

  test("allows for all earlier bookings behind a single carry-over", () => {
    // A prior balance of 1e37 can be produced by 1,000 bookings of 1e34.
    const { rows } = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.BALANCE }),
      hasPeriodFilter: true,
      hasBookingsBeforePeriod: true,
      balanceBeforePeriodRaw: toMoney("1e37"),
      bookings: createBookings([{ date: utcDate(2026, 0, 1), value: "1e-30" }]),
    });
    expect(rows[0]?.exactBalance).toBe(
      "1" + "0".repeat(37) + "." + "0".repeat(29) + "1",
    );
  });

  test("stops exposing original balances after the first conversion in a category", () => {
    const date = utcDate(2026, 0, 1);
    const bookings = createBookings([
      { date, value: "0.004" },
      { date, value: "0.003", valueInReferenceCurrency: "0.002" },
      { date, value: "0.001" },
    ]);
    bookings[1].currency = "EUR";
    const { rows } = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.EQUITY }),
      referenceCurrency: "CHF",
      bookings,
      hasPeriodFilter: true,
      hasBookingsBeforePeriod: false,
      balanceBeforePeriodRaw: toMoney(0),
    });
    expect(rows.map((row) => row.exactBalance)).toEqual([
      undefined,
      undefined,
      "-0.004",
    ]);
    expect(rows[1]).toMatchObject({ exactAmount: "0.003", balance: -0.006 });
  });

  test("orders rows newest-first and appends carry-over row for filtered assets", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.BALANCE }),
      bookings: createBookings([
        { date: utcDate(2026, 0, 10, 9), value: toMoney(-50) },
        { date: utcDate(2026, 0, 11, 9), value: toMoney(30) },
      ]),
      hasPeriodFilter: true,
      balanceBeforePeriodRaw: toMoney(200),
      hasBookingsBeforePeriod: true,
    });

    expect(result.rows).toEqual([
      expect.objectContaining({ date: "2026-01-11", balance: 180 }),
      expect.objectContaining({ date: "2026-01-10", balance: 150 }),
      expect.objectContaining({
        date: "",
        description: "Balance carried forward",
        balance: 200,
        isVirtualCarryOver: true,
      }),
    ]);
  });

  test("seeds filtered liability balances from pre-period totals", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.BALANCE }),
      bookings: createBookings([
        { date: utcDate(2026, 0, 10, 9), value: toMoney(20) },
      ]),
      hasPeriodFilter: true,
      balanceBeforePeriodRaw: toMoney(-100),
      hasBookingsBeforePeriod: true,
    });

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: "2026-01-10",
        balance: -80,
        debit: 20,
        credit: null,
        referenceDebit: 20,
        referenceCredit: null,
      }),
      expect.objectContaining({
        date: "",
        balance: -100,
        isVirtualCarryOver: true,
      }),
    ]);
  });

  test.each([AccountType.BALANCE])(
    "%s balances cross zero without changing debit/credit sides",
    (type) => {
      const result = deriveLedgerPresentationData({
        account: createAccount({ type }),
        bookings: createBookings([
          {
            date: utcDate(2026, 0, 10),
            value: -30,
            valueInReferenceCurrency: -60,
          },
          {
            date: utcDate(2026, 0, 11),
            value: 100,
            valueInReferenceCurrency: 200,
          },
          {
            date: utcDate(2026, 0, 12),
            value: -20,
            valueInReferenceCurrency: -40,
          },
        ]),
        hasPeriodFilter: true,
        balanceBeforePeriodRaw: toMoney(-50),
        hasBookingsBeforePeriod: true,
      });

      expect(result.rows).toEqual([
        expect.objectContaining({
          balance: 0,
          debit: null,
          credit: 20,
          referenceCredit: 40,
        }),
        expect.objectContaining({
          balance: 20,
          debit: 100,
          credit: null,
          referenceDebit: 200,
        }),
        expect.objectContaining({
          balance: -80,
          debit: null,
          credit: 30,
          referenceCredit: 60,
        }),
        expect.objectContaining({ balance: -50, isVirtualCarryOver: true }),
      ]);
    },
  );

  test("uses reference-currency running balance for filtered equity", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.EQUITY }),
      bookings: createBookings([
        {
          date: utcDate(2026, 0, 10, 9),
          value: toMoney(100),
          valueInReferenceCurrency: toMoney(150),
        },
        {
          date: utcDate(2026, 0, 11, 9),
          value: toMoney(-40),
          valueInReferenceCurrency: toMoney(-40),
        },
      ]),
      hasPeriodFilter: true,
      balanceBeforePeriodRaw: toMoney(0),
      hasBookingsBeforePeriod: false,
    });

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: "2026-01-11",
        referenceCredit: 40,
        balance: -110,
      }),
      expect.objectContaining({
        date: "2026-01-10",
        referenceDebit: 150,
        balance: -150,
      }),
    ]);
  });

  test("nulls filtered equity running balance from the first missing conversion", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.EQUITY }),
      bookings: createBookings([
        {
          date: utcDate(2026, 0, 10, 9),
          value: toMoney(100),
          valueInReferenceCurrency: toMoney(150),
        },
        {
          date: utcDate(2026, 0, 11, 9),
          value: toMoney(-40),
          valueInReferenceCurrency: null,
        },
      ]),
      hasPeriodFilter: true,
      balanceBeforePeriodRaw: toMoney(0),
      hasBookingsBeforePeriod: false,
    });

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: "2026-01-11",
        referenceCredit: null,
        balance: null,
      }),
      expect.objectContaining({
        date: "2026-01-10",
        referenceDebit: 150,
        balance: -150,
      }),
    ]);
  });

  test("keeps balances null for equity rows when no period filter is active", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.EQUITY }),
      bookings: createBookings([
        {
          date: utcDate(2026, 0, 10, 9),
          value: toMoney(100),
          valueInReferenceCurrency: toMoney(150),
        },
        {
          date: utcDate(2026, 0, 11, 9),
          value: toMoney(-40),
          valueInReferenceCurrency: toMoney(-40),
        },
      ]),
      hasPeriodFilter: false,
      balanceBeforePeriodRaw: toMoney(0),
      hasBookingsBeforePeriod: false,
    });

    expect(result.rows).toEqual([
      expect.objectContaining({
        date: "2026-01-11",
        balance: null,
      }),
      expect.objectContaining({
        date: "2026-01-10",
        balance: null,
      }),
    ]);
  });

  test("keeps 2-decimal exactness in running balances for floating-point edge values", () => {
    const result = deriveLedgerPresentationData({
      account: createAccount({ type: AccountType.BALANCE }),
      bookings: createBookings([
        { date: utcDate(2026, 0, 10, 9), value: toMoney(-8439.45) },
        { date: utcDate(2026, 0, 11, 9), value: toMoney(9311.0) },
      ]),
      hasPeriodFilter: false,
      balanceBeforePeriodRaw: toMoney(0),
      hasBookingsBeforePeriod: false,
    });

    expect(result.rows[0]?.balance).toBe(871.55);
  });
});
