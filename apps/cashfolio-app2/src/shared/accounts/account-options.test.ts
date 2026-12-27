import { expect, it } from "vitest";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import { createAppI18n } from "@/i18n";
import {
  createAccountOptions,
  type AccountOptionSource,
} from "./account-options";

const account: AccountOptionSource = {
  id: "checking",
  name: "Expense",
  groupPathSegments: ["Income", "Accounts"],
  type: AccountType.BALANCE,
  equityAccountSubtype: null,
  unit: null,
  currency: null,
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
};

it("translates only generated roots and leaves account names and groups intact", () => {
  const roots = [
    EquityAccountSubtype.INCOME,
    EquityAccountSubtype.EXPENSE,
    EquityAccountSubtype.GAIN_LOSS,
    EquityAccountSubtype.OPENING_BALANCES,
  ];
  const accounts = [
    account,
    ...roots.map((equityAccountSubtype) => ({
      ...account,
      type: AccountType.EQUITY,
      equityAccountSubtype,
    })),
  ];
  const options = createAccountOptions(
    accounts,
    () => true,
    createAppI18n("de").getFixedT(null, "transactions"),
  );
  expect(options.map((option) => option.treePath?.[0])).toEqual([
    "Konten",
    "Einnahmen",
    "Ausgaben",
    "Gewinn/Verlust",
    "Anfangsbestände",
  ]);
  expect(options[0]).toMatchObject({
    label: "Expense",
    treePath: ["Konten", "Income", "Accounts"],
  });
  expect(
    createAccountOptions(
      [account],
      () => true,
      createAppI18n("en").getFixedT(null, "transactions"),
    )[0].treePath?.[0],
  ).toBe("Accounts");
});
