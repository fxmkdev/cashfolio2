import { describe, expect, it } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import { getRebookTargets, type RebookBooking } from "./rebook-targets";

const booking = {
  bookingValue: 10,
  unit: Unit.CURRENCY,
  currency: "CHF",
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
};
const account = {
  value: "target",
  label: "Target",
  type: AccountType.BALANCE,
  equityAccountSubtype: null,
  unit: Unit.CURRENCY,
  currency: "CHF",
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
};

describe("common rebook targets", () => {
  const options = [
    account,
    { ...account, value: "current" },
    { ...account, value: "usd", currency: "USD" },
    {
      ...account,
      value: "opening",
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
    },
    {
      ...account,
      value: "expense",
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    },
    {
      ...account,
      value: "income",
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.INCOME,
    },
  ];
  function targets(bookings: RebookBooking[]) {
    return getRebookTargets({
      bookings,
      currentAccountId: "current",
      accountOptions: options,
    });
  }

  it("excludes the source, opening balances and incompatible accounts for a single booking", () => {
    expect(
      targets([booking]).rebookTargetAccountOptions.map(
        (option) => option.value,
      ),
    ).toEqual(["target", "expense"]);
  });

  it("retains archived metadata and label order for single and bulk rebooking", () => {
    const archived = {
      ...account,
      value: "old",
      label: "Former",
      archived: "account" as const,
    };
    for (const bookings of [
      [booking],
      [booking, { ...booking, bookingValue: -10 }],
    ]) {
      expect(
        getRebookTargets({
          bookings,
          currentAccountId: "current",
          accountOptions: [account, archived],
        }).rebookTargetAccountOptions,
      ).toEqual([archived, account]);
    }
  });

  it("requires compatibility with every booking's sign and unit", () => {
    expect(
      targets([booking, { ...booking, bookingValue: -10 }])
        .rebookTargetAccountOptions,
    ).toEqual([account]);
    expect(targets([booking, { ...booking, currency: "USD" }])).toEqual({
      hasCompleteBookingUnit: true,
      rebookTargetAccountOptions: [],
    });
  });

  it("distinguishes empty or incomplete selections from a valid booking with no targets", () => {
    const incomplete = {
      hasCompleteBookingUnit: false,
      rebookTargetAccountOptions: [],
    };
    expect(targets([])).toEqual(incomplete);
    expect(targets([{ ...booking, unit: null }])).toEqual(incomplete);
    expect(targets([{ ...booking, currency: null }])).toEqual(incomplete);
    expect(targets([booking, { ...booking, currency: null }])).toEqual(
      incomplete,
    );
    expect(targets([{ ...booking, currency: "EUR" }])).toEqual({
      hasCompleteBookingUnit: true,
      rebookTargetAccountOptions: [],
    });
  });

  it("permits mixed booking units in a compatible unitless equity target", () => {
    const unitless = {
      ...account,
      unit: null,
      type: AccountType.EQUITY,
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    };
    expect(
      getRebookTargets({
        bookings: [booking, { ...booking, currency: "USD" }],
        currentAccountId: "current",
        accountOptions: [unitless],
      }).rebookTargetAccountOptions,
    ).toEqual([unitless]);
  });
});
