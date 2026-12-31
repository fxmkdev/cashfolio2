import { Unit } from "../../src/.prisma-client/enums";
import {
  agGridCellByColId,
  agGridRowByText,
  setGridCellValue,
} from "../support/grid";
import {
  getTransactionBookingsByDescription,
  seedTransactionsPageScenario,
  seedDatabase,
  type SeededData,
} from "../support/db";
import { expect, test, type Locator, type Page } from "../support/fixtures";
import { selectSegmentedControlOption } from "../support/segmented-control";

let seeded: SeededData;

function accountOptionNameRegex(name: string): RegExp {
  return new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

function accountLeafOption(page: Page, name: string): Locator {
  return page
    .getByRole("option", {
      name: accountOptionNameRegex(name),
    })
    .filter({ hasNot: page.getByRole("button") })
    .first();
}

async function selectAccountLeaf(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(name);
  const option = accountLeafOption(page, name);
  await expect(option).toBeVisible();
  await option.click();
}

async function setGridAccountCellValue(args: {
  dialog: Locator;
  rowIndex: number;
  accountName: string;
}) {
  const cell = args.dialog
    .locator(
      `.ag-grid-scrolling-container > .ag-row[row-index="${args.rowIndex}"] [col-id="account"]`,
    )
    .first();

  await expect(cell).toBeVisible();
  await cell.click({ force: true });

  let editorInput = args.dialog
    .locator(".ag-cell-inline-editing input:not([type='hidden'])")
    .first();
  if (!(await editorInput.isVisible())) {
    await cell.press("Enter");
    editorInput = args.dialog
      .locator(".ag-cell-inline-editing input:not([type='hidden'])")
      .first();
  }

  await expect(editorInput).toBeVisible();
  await editorInput.fill(args.accountName);
  await selectAccountLeaf(args.dialog.page(), args.accountName);
  await args.dialog.page().keyboard.press("Enter");
}

async function rowIndex(row: Locator): Promise<number> {
  const index = await row.getAttribute("row-index");
  expect(index).not.toBeNull();
  return Number(index);
}

async function selectBookingCurrency(row: Locator, currency: string) {
  for (const [column, value] of [
    ["unit", "Currency"],
    ["ccy", currency],
  ] as const) {
    const cell = agGridCellByColId(row, column);
    await cell.click();
    const editor = cell.locator("input:not([type='hidden'])");
    if (!(await editor.isVisible())) await cell.press("Enter");
    await editor.fill(value);
    await row.page().getByRole("option", { name: value, exact: true }).click();
    await row.page().keyboard.press("Enter");
    await expect(cell).toHaveText(value);
  }
}

test.beforeAll(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });
});

test("period controls preserve search context and follow browser history", async ({
  page,
}) => {
  await page.goto(
    `/${seeded.accountBookId}/transactions?period=2026-05&source=period-filter&transactionId=missing`,
  );
  const picker = page.getByTestId("period-picker-trigger");
  await expect(picker).toContainText("May 2026");
  await page.getByRole("button", { name: "Next Period" }).click();
  await expect(picker).toContainText("June 2026");
  const nextUrl = new URL(page.url());
  expect(nextUrl.searchParams.get("period")).toBe("2026-06");
  expect(nextUrl.searchParams.get("transactionId")).toBeNull();
  expect(nextUrl.searchParams.get("source")).toBe("period-filter");

  await page.goBack();
  await expect(picker).toContainText("May 2026");
  await page.goForward();
  await expect(picker).toContainText("June 2026");

  await picker.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await expect(page.getByRole("button", { name: "Clear Filter" })).toHaveCount(
    0,
  );
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Period Mode" }),
    "Years",
  );
  await expect(page.getByTestId("period-year-picker")).toBeVisible();
  await expect(picker).toHaveText("June 2026");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("period-year-picker")).toBeHidden();
  await expect(page).toHaveURL(nextUrl.href);
  await picker.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await expect(page.getByTestId("period-month-picker")).toBeVisible();

  await page.goto(`/${seeded.accountBookId}/transactions`);
  await expect(picker).not.toContainText("All Periods");
  expect(new URL(page.url()).searchParams.get("period")).toBeNull();
});

test("Forward discards an open 12 Months picker when restoring a calendar month", async ({
  page,
}) => {
  await page.goto(`/${seeded.accountBookId}/transactions?period=12m-2026-06`);
  const trigger = page.getByTestId("period-picker-trigger");
  const grid = page.getByTestId("period-month-picker");
  const mode = page.getByRole("radiogroup", { name: "Period Mode" });
  await trigger.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();

  await grid.getByRole("button", { name: "May 2026" }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(trigger).toHaveText("May 2026");
  const mayUrl = page.url();
  expect(new URL(mayUrl).searchParams.get("period")).toBe("2026-05");

  await page.goBack();
  await expect(trigger).toContainText("Jun 2026");
  await trigger.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await expect(mode.getByRole("radio", { name: "Months" })).toBeChecked();
  await page.goForward();
  await expect(trigger).toHaveText("May 2026");
  await expect(mode).toBeHidden();

  await trigger.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await expect(
    mode.getByRole("radio", { name: "Months", exact: true }),
  ).toBeChecked();
  await expect(grid.getByRole("button", { name: "May 2026" })).toHaveAttribute(
    "data-selected",
    "true",
  );
  await expect(page).toHaveURL(mayUrl);
});

test("lists transactions with booking details, carries account link context, and creates transactions", async ({
  page,
}) => {
  const scenario = await seedTransactionsPageScenario({
    accountBookId: seeded.accountBookId,
    cashAccountId: seeded.cashAccount.id,
    savingsAccountId: seeded.savingsAccount.id,
    expenseAccountId: seeded.expenseAccount.id,
  });

  await page.goto(`/${seeded.accountBookId}/accounts?tab=ASSET&mode=active`);
  await page.getByRole("link", { name: "Transactions" }).click();

  await expect(page).toHaveURL(
    new RegExp(`/${seeded.accountBookId}/transactions`),
  );
  await expect(
    page.getByRole("heading", { name: "Transactions" }),
  ).toBeVisible();

  await page.goto(`/${seeded.accountBookId}/transactions?period=2026-05`);
  await expect(page.getByTestId("period-picker-trigger")).toContainText(
    "May 2026",
  );

  const newerTransactionRow = agGridRowByText(page, scenario.newerDescription);
  const olderTransactionRow = agGridRowByText(page, scenario.olderDescription);
  await expect(newerTransactionRow).toBeVisible();
  await expect(olderTransactionRow).toBeVisible();
  expect(await rowIndex(newerTransactionRow)).toBeLessThan(
    await rowIndex(olderTransactionRow),
  );
  await expect(
    agGridCellByColId(newerTransactionRow, "debitAccounts"),
  ).toContainText(seeded.cashAccount.name);
  await expect(
    agGridCellByColId(newerTransactionRow, "creditAccounts"),
  ).toContainText(seeded.expenseAccount.name);
  await expect(
    agGridCellByColId(newerTransactionRow, "referenceAmount"),
  ).toContainText("125.00");

  await agGridCellByColId(newerTransactionRow, "date").click();
  const details = page.getByRole("region", {
    name: `Transaction Details: ${scenario.newerDescription}`,
  });
  await expect(details).toBeVisible();
  const newerCashBookingRow = agGridRowByText(
    page,
    `${scenario.newerDescription} Cash`,
  );
  await expect(newerCashBookingRow).toBeVisible();
  await expect(agGridCellByColId(newerCashBookingRow, "debit")).toContainText(
    "125.00",
  );
  await expect(agGridCellByColId(newerCashBookingRow, "credit")).toHaveText("");

  await expect(
    page.getByRole("grid", { name: "Transactions", exact: true }),
  ).toBeVisible();
  await expect(
    details.getByRole("grid", { name: "Transaction bookings" }),
  ).toBeVisible();
  await expect(page.locator(".ag-details-row")).toHaveCount(0);

  await agGridCellByColId(newerCashBookingRow, "account")
    .getByRole("link", { name: seeded.cashAccount.name })
    .click();

  await expect(page).toHaveURL(
    new RegExp(`/${seeded.accountBookId}/${seeded.cashAccount.id}`),
  );
  const ledgerUrl = new URL(page.url());
  expect(ledgerUrl.searchParams.get("period")).toBe("2026-05");
  expect(ledgerUrl.searchParams.get("transactionId")).toBe(
    scenario.newerTransactionId,
  );
  await expect(
    agGridRowByText(page, `${scenario.newerDescription} Cash`),
  ).toBeVisible();

  await page.goto(`/${seeded.accountBookId}/transactions?period=2026-05`);
  await page.getByRole("button", { name: "Add Transaction" }).click();
  const createDialog = page.getByRole("dialog", { name: "Add Transaction" });
  await expect(createDialog).toBeVisible();
  await expect(
    createDialog.getByRole("button", { name: "Add Booking" }),
  ).toBeVisible();

  const createdDescription = "E2E Transactions Created";
  await createDialog.getByLabel("Date").fill("05/13/2026");
  await createDialog.getByLabel("Description").fill(createdDescription);
  await setGridCellValue(createDialog, 0, "date", "05/13/2026");
  await setGridAccountCellValue({
    dialog: createDialog,
    rowIndex: 0,
    accountName: seeded.cashAccount.name,
  });
  await setGridCellValue(createDialog, 0, "credit", "88");
  await setGridCellValue(createDialog, 1, "date", "05/13/2026");
  await setGridAccountCellValue({
    dialog: createDialog,
    rowIndex: 1,
    accountName: seeded.expenseAccount.name,
  });
  // The Transactions page has no current ledger to supply a booking unit.
  await selectBookingCurrency(
    createDialog
      .getByRole("row")
      .filter({ hasText: seeded.expenseAccount.name }),
    "CHF",
  );
  await setGridCellValue(createDialog, 1, "debit", "88");
  await createDialog.getByRole("button", { name: "Create" }).click();

  await expect(agGridRowByText(page, createdDescription)).toBeVisible();
  await expect(
    page.getByRole("region", {
      name: `Transaction Details: ${createdDescription}`,
    }),
  ).toBeVisible();
  const bookings = await getTransactionBookingsByDescription({
    accountBookId: seeded.accountBookId,
    description: createdDescription,
  });
  expect(bookings).toHaveLength(2);
  expect(bookings.every((booking) => booking.unit === Unit.CURRENCY)).toBe(
    true,
  );
  expect(
    bookings.map((booking) => booking.value).sort((a, b) => a - b),
  ).toEqual([-88, 88]);
});
