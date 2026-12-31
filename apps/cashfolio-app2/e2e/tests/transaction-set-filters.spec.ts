import { createId } from "@paralleldrive/cuid2";
import { Unit } from "../../src/.prisma-client/enums";
import { seedDatabase, type SeededData } from "../support/db";
import { prisma } from "../support/db-client";
import { expect, test, type Page } from "../support/fixtures";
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

function setFilter(page: Page, column: string) {
  const button = page.locator(
    `.ag-header-cell[col-id="${column}"] .ag-header-cell-filter-button`,
  );
  const item = (label: string) =>
    page
      .locator(".ag-set-filter-item")
      .filter({ has: page.getByText(label, { exact: true }) });
  const selectAll = item("(Select All)");
  async function close() {
    await page.getByRole("columnheader", { name: "Date", exact: true }).click();
    await expect(selectAll).toBeHidden();
  }
  async function reopen() {
    await close();
    await button.click();
  }
  return { button, item, selectAll, close, reopen };
}

async function switchToYear(page: Page) {
  const picker = page.getByTestId("period-picker-trigger");
  await picker.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Period Mode" }),
    "Years",
  );
  await page
    .getByTestId("period-year-picker")
    .getByRole("button", { name: "2026" })
    .click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(picker).toHaveText("2026");
}

test("a filtered ledger opens the linked booking in the counterparty ledger", async ({
  page,
}) => {
  const { accountBookId, unitlessExpenseAccount, cashAccount, cryptoAccount } =
    seeded;
  await page.goto(
    `/${accountBookId}/${unitlessExpenseAccount.id}?period=2026-05`,
  );
  const filter = setFilter(page, "counterpartyAccounts");
  await filter.button.click();
  await filter.item(cryptoAccount.name).click();
  await expect(
    agGridRowByText(page, `Filter ${cryptoAccount.name}`),
  ).toHaveCount(0);
  await filter.close();

  const booking = agGridRowByText(page, `Filter ${cashAccount.name}`);
  await booking
    .getByRole("link", { name: cashAccount.name, exact: true })
    .click();
  await expect(page).toHaveURL(
    `/${accountBookId}/${cashAccount.id}?period=2026-05`,
  );
  await expect(
    booking.getByRole("link", {
      name: unitlessExpenseAccount.name,
      exact: true,
    }),
  ).toBeVisible();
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

    const filter = setFilter(page, column);
    const cryptoOption = filter.item(
      excluded === "BTC" ? excluded : seeded[excluded].name,
    );
    const oneSelected = ledger
      ? "1 booking selected"
      : "1 transaction selected";
    await filter.button.click();
    if (column === "unitIdentifier")
      await expect(filter.item("CHF")).toBeVisible();
    await cryptoOption.click();
    await expect(status).toContainText(oneSelected);
    await expect(crypto).toHaveCount(0);
    await expect(cash).toBeVisible();
    await filter.reopen();
    await expect(cryptoOption.locator("input")).not.toBeChecked();

    await cryptoOption.click();
    await expect(crypto).toBeVisible();
    await expect(status).toContainText(oneSelected);
    await expect(filter.selectAll.locator("input")).toBeChecked();
    await filter.selectAll.click();
    await expect(toolbar).toHaveCount(0);
    await expect(cash).toHaveCount(0);
    await expect(crypto).toHaveCount(0);
    await filter.reopen();
    await expect(filter.selectAll.locator("input")).not.toBeChecked();

    await filter.selectAll.click();
    await expect(cash).toBeVisible();
    await expect(crypto).toBeVisible();
    await expect(toolbar).toHaveCount(0);

    // A period change clears bulk selection and rebuilds the Transactions columns.
    if (!ledger) {
      await cryptoOption.click();
      await expect(crypto).toHaveCount(0);
      await switchToYear(page);
      await filter.button.click();
      await expect(cryptoOption.locator("input")).not.toBeChecked();
      await expect(crypto).toHaveCount(0);
      await expect(cash).toBeVisible();
    }
  });
}
