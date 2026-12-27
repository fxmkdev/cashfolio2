import { createId } from "@paralleldrive/cuid2";
import { Unit } from "../../src/.prisma-client/enums";
import { seedDatabase, type SeededData } from "../support/db";
import { prisma } from "../support/db-client";
import { expect, test } from "../support/fixtures";
import {
  agGridRowByText,
  clickGridRowSelectionCheckbox,
} from "../support/grid";
import { selectSegmentedControlOption } from "../support/segmented-control";

let seeded: SeededData;

test.beforeAll(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });

  // Opposite booking directions give both Transactions account filters two values.
  for (const { counterparty, value, unit } of [
    {
      counterparty: seeded.cashAccount,
      value: 10,
      unit: { unit: Unit.CURRENCY, currency: "CHF" },
    },
    {
      counterparty: seeded.cryptoAccount,
      value: -1,
      unit: { unit: Unit.CRYPTOCURRENCY, cryptocurrency: "BTC" },
    },
  ]) {
    const description = `Filter ${counterparty.name}`;
    await prisma.transaction.create({
      data: {
        id: createId(),
        accountBookId: seeded.accountBookId,
        description,
        bookings: {
          create: [seeded.unitlessExpenseAccount, counterparty].map(
            (account, index) => ({
              id: createId(),
              accountId: account.id,
              date: new Date("2026-05-10"),
              description,
              ...unit,
              value: index === 0 ? value : -value,
              sortOrder: index,
            }),
          ),
        },
      },
    });
  }
});

for (const [view, column, excluded] of [
  ["Ledger", "counterpartyAccounts", "cryptoAccount"],
  ["Ledger", "unitIdentifier", "BTC"],
  ["Transactions", "debitAccounts", "cryptoAccount"],
  ["Transactions", "creditAccounts", "unitlessExpenseAccount"],
  ["Transactions", "unitIdentifiers", "BTC"],
] as const) {
  test(`${view} preserves the ${column} Set Filter when columns rebuild`, async ({
    page,
  }) => {
    const ledger = view === "Ledger";
    const route = ledger ? seeded.unitlessExpenseAccount.id : "transactions";
    await page.goto(`/${seeded.accountBookId}/${route}?period=2026-05`);

    const cash = agGridRowByText(page, `Filter ${seeded.cashAccount.name}`);
    const crypto = agGridRowByText(page, `Filter ${seeded.cryptoAccount.name}`);
    const toolbar = page.getByRole("toolbar", { name: "Selected Row Actions" });
    const status = toolbar.getByRole("status");
    await clickGridRowSelectionCheckbox(cash);
    await clickGridRowSelectionCheckbox(crypto);
    await expect(status).toContainText(
      ledger ? "2 bookings selected" : "2 transactions selected",
    );

    const filter = page.locator(
      `.ag-header-cell[col-id="${column}"] .ag-header-cell-filter-button`,
    );
    const item = (label: string) =>
      page
        .locator(".ag-set-filter-item")
        .filter({ has: page.getByText(label, { exact: true }) });
    const cryptoOption = item(
      excluded === "BTC" ? excluded : seeded[excluded].name,
    );
    const selectAll = item("(Select All)");
    async function reopenFilter() {
      await page
        .getByRole("columnheader", { name: "Date", exact: true })
        .click();
      await expect(selectAll).toBeHidden();
      await filter.click();
    }

    await filter.click();
    if (column === "unitIdentifier") await expect(item("CHF")).toBeVisible();
    await cryptoOption.click();
    await expect(status).toContainText(
      ledger ? "1 booking selected" : "1 transaction selected",
    );
    await expect(crypto).toHaveCount(0);
    await expect(cash).toBeVisible();
    await reopenFilter();
    await expect(cryptoOption.locator("input")).not.toBeChecked();

    // Changing the period rebuilds Transactions columns with the same two rows.
    if (!ledger) {
      const picker = page.getByTestId("period-picker-trigger");
      await picker.click();
      await selectSegmentedControlOption(
        page.getByRole("radiogroup", { name: "Period Mode" }),
        "Year",
      );
      await expect(picker).toHaveText("2026");
      await page.keyboard.press("Escape");
      await filter.click();
      await expect(cryptoOption.locator("input")).not.toBeChecked();
      await expect(crypto).toHaveCount(0);
      await expect(cash).toBeVisible();
    }

    await cryptoOption.click();
    await expect(crypto).toBeVisible();
    await expect(selectAll.locator("input")).toBeChecked();
    await selectAll.click();
    await expect(toolbar).toHaveCount(0);
    await expect(cash).toHaveCount(0);
    await expect(crypto).toHaveCount(0);
    await reopenFilter();
    await expect(selectAll.locator("input")).not.toBeChecked();

    await selectAll.click();
    await expect(cash).toBeVisible();
    await expect(crypto).toBeVisible();
  });
}
