import { uploadStatementFile } from "../support/ui";
import { expandArchivedGroups } from "../support/grid";
import { Buffer } from "node:buffer";
import Decimal from "decimal.js";
import { formatUtcDateForLocale } from "../../src/shared/date";
import {
  generateStagingDataset,
  generateStatementImportSample,
} from "../../src/staging-seed/dataset";
import {
  insertSeedBooks,
  type SeedSummary,
} from "../../src/staging-seed/writer";
import {
  agGridCellByColId,
  agGridPinnedBottomRow,
  agGridRowByText,
  scrollGridToRight,
  setGridAccountTreeCellValue,
} from "../support/grid";
import { assertSafeWriteTarget, prisma } from "../support/db-client";
import { expect, test } from "../support/fixtures";
import { doubleClickHistoryPoint, historyAllRange } from "../support/history";
import { selectSegmentedControlOption } from "../support/segmented-control";
import { selectReportGrouping } from "../support/report-page";

const today = new Date("2026-10-10T00:00:00Z");
let seeded: SeedSummary;
let bankAccountId: string;
let previousLocale: string | null = null;

async function preciseReportAmount(
  row: ReturnType<typeof agGridRowByText>,
  column: string,
) {
  const button = agGridCellByColId(row, column).getByRole("button");
  const amount = await button.getAttribute("aria-label");
  if (!amount) throw new Error("Missing precise report amount");
  return new Decimal(amount.replace(/[^\d.-]/g, ""));
}

function seededBook(key: string) {
  const book = seeded.books.find((candidate) => candidate.key === key);
  if (!book) throw new Error(`Missing synthetic book ${key}.`);
  return book;
}

test.beforeAll(async ({ e2eExternalId }) => {
  assertSafeWriteTarget();
  previousLocale =
    (
      await prisma.user.findUnique({
        where: { externalId: e2eExternalId },
        select: { locale: true },
      })
    )?.locale ?? null;
  const user = await prisma.user.upsert({
    where: { externalId: e2eExternalId },
    update: { locale: "en-CH" },
    create: { externalId: e2eExternalId, locale: "en-CH" },
    select: { id: true },
  });
  // Add books only for this worker; never run staging's destructive replacement
  // against the shared E2E database or other workers' fixtures.
  seeded = await prisma.$transaction(
    (tx) => insertSeedBooks(tx, generateStagingDataset(today), [user]),
    { timeout: 120_000 },
  );
  const bank = await prisma.account.findFirstOrThrow({
    where: {
      accountBookId: seededBook("household").id,
      name: "Everyday account CHF",
    },
    select: { id: true },
  });
  bankAccountId = bank.id;
});

test.afterAll(async ({ e2eExternalId }) => {
  // Worker identities are reused by later files; keep this locale fixture local.
  await prisma.user.updateMany({
    where: { externalId: e2eExternalId },
    data: { locale: previousLocale },
  });
});

test("synthetic household data supports reports and twelve complete years of history", async ({
  page,
}) => {
  // Cold yearly History computation and its large fixture are deliberately
  // heavier than ordinary page checks, especially with revision triggers.
  test.setTimeout(120_000);
  const household = seededBook("household");
  await page.goto(`/${household.id}/dashboard?period=2026-10`);
  await expect(
    page.getByRole("heading", { name: "October 2026" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Contribution to Total Return" }),
  ).toBeVisible();
  await expect(page.getByTestId("period-breakdown-chart")).toBeVisible();
  await expect(
    page.getByText(
      /skipped because reference-currency balances were unavailable\./,
    ),
  ).toHaveCount(0);

  await page.goto(`/${household.id}/history?mode=year`);
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.locator(".ag-charts-wrapper canvas").first()).toBeVisible();
  // The first ten years can render before the earlier batch completes.
  await expect(historyAllRange(page)).toBeEnabled({ timeout: 60_000 });
  await expect(page.getByText("No periods available yet.")).toHaveCount(0);
  await expect(
    page
      .getByRole("radiogroup", { name: "History Period Mode" })
      .getByRole("radio", { name: "Yearly" }),
  ).toBeChecked();
});

test("Yearly History opens electricity bills for the first full year", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = seededBook("household");
  const electricity = await prisma.account.findFirstOrThrow({
    where: { accountBookId: household.id, name: "Electricity" },
    select: { id: true },
  });
  await page.goto(
    `/${household.id}/history?mode=year&metric=expenses&expenseScope=account:${electricity.id}`,
  );
  // The first bar is the partial opening year, July to December 2013.
  await doubleClickHistoryPoint(page, 1);
  await expect(page.getByTestId("period-picker-trigger")).toContainText("2014");
  await expect(agGridRowByText(page, "Electricity bill")).toBeVisible();
});

test("historical expenses drill through Housing and Utilities to the electricity bill", async ({
  page,
}) => {
  const household = seededBook("household");
  await page.goto(`/${household.id}/dashboard?period=2018-01`);
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Breakdown Type", exact: true }),
    "Expenses",
  );
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Breakdown Chart Type", exact: true }),
    "Table",
  );
  const table = page.getByTestId("period-breakdown-table");
  for (const label of ["Housing", "Utilities"]) {
    const row = table
      .locator(".ag-row")
      .filter({ has: page.getByText(label, { exact: true }) })
      .first();
    await expect(row).toBeVisible();
    if (label === "Utilities") {
      // CHF 68.25 electricity, 188 heating and 54 internet.
      await expect(agGridCellByColId(row, "value")).toHaveText("310");
      expect((await preciseReportAmount(row, "value")).toString()).toBe(
        "310.25",
      );
    }
    const expand = row.locator(".ag-group-contracted").first();
    if (await expand.isVisible()) await expand.click();
  }
  await table.getByText("Electricity", { exact: true }).dblclick();
  await expect(page.getByTestId("period-picker-trigger")).toContainText(
    "January 2018",
  );
  await expect(agGridRowByText(page, "Electricity bill")).toBeVisible();
});

test("the default cash hierarchy rolls up populated sibling asset classes", async ({
  page,
}) => {
  await page.goto(`/${seededBook("household").id}/dashboard?period=2026-10`);
  await selectReportGrouping(page, "Asset Class");
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Allocation Chart Type" }),
    "Table",
  );
  const table = page.getByTestId("period-allocation-breakdown-table");
  const row = (id: string) =>
    table.locator(
      `.ag-grid-scrolling-container > .ag-row[row-id="asset-class:${id}"]`,
    );
  const cash = row("CASH_AND_CASH_EQUIVALENTS");
  await expect(cash).toBeVisible();
  const expander = cash.locator(".ag-group-contracted");
  if (await expander.isVisible()) await expander.click();
  const deposits = row("BANK_DEPOSITS");
  const physicalCash = row("PHYSICAL_CASH");
  await expect(deposits).toBeVisible();
  await expect(physicalCash).toBeVisible();
  await expect(deposits).toHaveClass(/\bag-row-level-1\b/);
  await expect(physicalCash).toHaveClass(/\bag-row-level-1\b/);
  const amount = (target: typeof cash) => preciseReportAmount(target, "value");
  expect((await amount(deposits)).isPositive()).toBe(true);
  expect((await amount(physicalCash)).isPositive()).toBe(true);
  expect(
    (await amount(cash))
      .minus((await amount(deposits)).plus(await amount(physicalCash)))
      .abs()
      .lessThanOrEqualTo("0.01"),
  ).toBe(true);
});

test("USD investment grouping combines two active currency accounts", async ({
  page,
}) => {
  const household = seededBook("household");
  await page.goto(`/${household.id}/dashboard?period=2026-10`);
  await selectReportGrouping(page, "Asset Class");
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Gains/Losses Chart Type" }),
    "Table",
  );
  const table = page.getByTestId("period-gains-losses-breakdown-table");
  for (const id of [
    "asset-class:CASH_AND_CASH_EQUIVALENTS",
    "asset-class:BANK_DEPOSITS",
    "gain-loss-investment:BANK_DEPOSITS:CURRENCY:USD",
  ]) {
    const row = table.locator(
      `.ag-grid-scrolling-container > .ag-row[row-id="${id}"]`,
    );
    await expect(row).toBeVisible();
    const expander = row.locator(".ag-group-contracted");
    if (await expander.isVisible()) await expander.click();
  }
  const amount = (row: ReturnType<typeof agGridRowByText>) =>
    preciseReportAmount(row, "totalGainLoss");
  const broker = table
    .locator(".ag-grid-scrolling-container > .ag-row")
    .filter({ hasText: "Broker cash USD" });
  const savings = table
    .locator(".ag-grid-scrolling-container > .ag-row")
    .filter({ hasText: "USD Savings Account" });
  await expect(broker).toHaveCount(1);
  await expect(savings).toHaveCount(1);
  const group = table.locator(
    '.ag-grid-scrolling-container > .ag-row[row-id="gain-loss-investment:BANK_DEPOSITS:CURRENCY:USD"]',
  );
  expect((await amount(savings)).isZero()).toBe(false);
  // Each level is independently rounded to cents at the response boundary.
  expect(
    (await amount(group))
      .minus((await amount(broker)).plus(await amount(savings)))
      .abs()
      .lessThanOrEqualTo("0.01"),
  ).toBe(true);
});

test("the managed portfolio separates cash flows from explicit statement gains and losses", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = seededBook("household");
  const portfolio = await prisma.account.findFirstOrThrow({
    where: { accountBookId: household.id, name: "Managed Portfolio CHF" },
  });
  expect(portfolio.trackingMethod).toBe("TOTAL_PORTFOLIO_VALUE");

  await page.goto(`/${household.id}/accounts?tab=ASSET`);
  const investments = agGridRowByText(page, "Investments");
  await expect(investments).toBeVisible();
  const expander = investments.locator(".ag-group-contracted");
  if (await expander.isVisible()) await expander.click();
  await scrollGridToRight(page);
  await expect(
    agGridCellByColId(
      agGridRowByText(page, "Managed Portfolio CHF"),
      "assetClass",
    ),
  ).toHaveText("Multi-Asset Investments");
  await page.goto(`/${household.id}/${portfolio.id}?period=2026-10`);
  await expect(
    page.getByTitle("Asset Class: Multi-Asset Investments", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Managed Portfolio CHF", exact: true }),
  ).toBeVisible();
  await expect(
    agGridRowByText(page, "Managed portfolio: contribution"),
  ).toBeVisible();
  await expect(
    agGridCellByColId(
      agGridRowByText(page, "Managed portfolio: statement valuation"),
      "balance",
    ),
  ).toHaveText(/64[’']100\.00/);

  for (const [period, expectedGainLoss] of [
    ["2026-10", "600"],
    ["2023-11", "-350"],
  ]) {
    await page.goto(`/${household.id}/dashboard?period=${period}`);
    await selectReportGrouping(page, "Asset Class");
    await selectSegmentedControlOption(
      page.getByRole("radiogroup", { name: "Gains/Losses Chart Type" }),
      "Table",
    );
    const table = page.getByTestId("period-gains-losses-breakdown-table");
    await expect(table).toBeVisible();
    const classRow = table
      .locator(".ag-grid-scrolling-container > .ag-row")
      .filter({ hasText: /^Multi-Asset Investments/ });
    await expect(classRow).toBeVisible();
    const classExpander = classRow.locator(".ag-group-contracted");
    if (await classExpander.isVisible()) await classExpander.click();
    const investmentRow = table.locator(
      '.ag-grid-scrolling-container > .ag-row[row-id="gain-loss-investment:MULTI_ASSET_INVESTMENTS:managed-portfolios"]',
    );
    await expect(investmentRow).toBeVisible();
    await expect(agGridCellByColId(investmentRow, "totalGainLoss")).toHaveText(
      expectedGainLoss,
    );
    const investmentExpander = investmentRow.locator(".ag-group-contracted");
    if (await investmentExpander.isVisible()) await investmentExpander.click();
    const portfolioRow = table
      .locator(".ag-grid-scrolling-container > .ag-row")
      .filter({ hasText: "Managed Portfolio CHF" });
    await expect(portfolioRow).toHaveCount(1);
    await expect(agGridCellByColId(portfolioRow, "totalGainLoss")).toHaveText(
      expectedGainLoss,
    );
    await expect(table.getByText("Explicit G/L", { exact: true })).toHaveCount(
      0,
    );
    await expect(agGridCellByColId(classRow, "totalGainLoss")).toHaveText(
      expectedGainLoss,
    );
    await portfolioRow.dblclick();
    await expect(page).toHaveURL(
      new RegExp(
        `/${household.id}/dashboard/gains-losses/${portfolio.id}\\?period=${period}$`,
      ),
    );
    await expect(
      page.getByRole("heading", { name: "Recorded Adjustments" }),
    ).toBeVisible();
    await expect(
      page.getByText("Managed portfolio: statement valuation"),
    ).toBeVisible();
  }
});

test("the seeded EUR card purchase explains its gain/loss asset-class grouping", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = seededBook("household");
  const travel = await prisma.account.findFirstOrThrow({
    where: { accountBookId: household.id, name: "Hotels" },
  });
  const purchase = await prisma.transaction.findFirstOrThrow({
    where: {
      accountBookId: household.id,
      description: "Grouping demo: EUR card purchase settled in CHF",
    },
    include: { bookings: true },
  });
  expect(purchase.bookings).toHaveLength(2);
  for (const booking of purchase.bookings) {
    expect(booking.date.toISOString()).toBe("2026-10-08T00:00:00.000Z");
  }
  await page.goto(`/${household.id}/dashboard?period=2026-10`);
  await selectReportGrouping(page, "Asset Class");
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Gains/Losses Chart Type" }),
    "Table",
  );
  const table = page.getByTestId("period-gains-losses-breakdown-table");
  await expect(table).toBeVisible();
  const classRow = table
    .locator(".ag-grid-scrolling-container > .ag-row")
    .filter({ hasText: /^Cash & Cash Equivalents/ });
  await expect(classRow).toBeVisible();
  const expander = classRow.locator(".ag-group-contracted");
  if (await expander.isVisible()) await expander.click();
  const bankDepositsRow = table.locator(
    '.ag-grid-scrolling-container > .ag-row[row-id="asset-class:BANK_DEPOSITS"]',
  );
  await expect(bankDepositsRow).toBeVisible();
  const bankDepositsExpander = bankDepositsRow.locator(".ag-group-contracted");
  if (await bankDepositsExpander.isVisible())
    await bankDepositsExpander.click();
  const eurRow = table.locator(
    '.ag-grid-scrolling-container > .ag-row[row-id="gain-loss-investment:BANK_DEPOSITS:CURRENCY:EUR"]',
  );
  await expect(eurRow).toBeVisible();
  const eurExpander = eurRow.locator(".ag-group-contracted");
  if (await eurExpander.isVisible()) await eurExpander.click();
  const travelRow = table
    .locator(".ag-grid-scrolling-container > .ag-row")
    .filter({ hasText: /^Hotels\b/ });
  await expect(travelRow).toHaveCount(1);
  // E2E's fixed EUR/CHF rate is 0.5 / 1.1: EUR 100 minus CHF 105.
  await expect(agGridCellByColId(travelRow, "totalGainLoss")).toHaveText("-60");
  expect(
    (await preciseReportAmount(travelRow, "totalGainLoss")).toString(),
  ).toBe("-59.55");
  await travelRow.dblclick();
  await expect(page).toHaveURL(
    new RegExp(
      `/${household.id}/dashboard/gains-losses/${travel.id}\\?period=2026-10$`,
    ),
  );
  await expect(
    page.getByText(
      "Grouped under Cash & Cash Equivalents / Bank Deposits based on the originating account: Everyday account CHF.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Execution Residuals", exact: true }),
  ).toBeVisible();
  const residualRow = page.getByRole("row").filter({
    hasText: "Execution residual allocated by absolute converted amount.",
  });
  await expect(residualRow).toHaveCount(1);
  await expect(residualRow.locator('[col-id="amount"]')).toContainText(
    "-59.55",
  );
  await residualRow.getByRole("button", { name: "Open Transaction" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === `/${household.id}/transactions` &&
      url.searchParams.get("period") === "2026-10",
  );
  await expect(
    agGridRowByText(page, "Grouping demo: EUR card purchase settled in CHF"),
  ).toHaveAttribute("row-id", purchase.id);
});

test("configured testers can switch to empty and valuation edge-case books", async ({
  page,
}) => {
  const household = seededBook("household");
  const empty = seededBook("empty");
  const edgeCases = seededBook("edge-cases");
  await page.goto(`/${household.id}/accounts?tab=ASSET&mode=active`);
  await page.getByRole("button", { name: household.name, exact: true }).click();
  await page.getByRole("menuitem", { name: empty.name, exact: true }).click();
  await expect(page).toHaveURL(`/${empty.id}/dashboard`);
  const accountsLink = page.getByRole("link", {
    name: "Accounts",
    exact: true,
  });
  const emptyAccountsPath = `/${empty.id}/accounts`;
  await expect(accountsLink).toHaveAttribute(
    "href",
    new RegExp(`^${emptyAccountsPath}(?:\\?|$)`),
  );
  await accountsLink.click();
  await expect(page).toHaveURL((url) => url.pathname === emptyAccountsPath);
  await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add Account", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: empty.name, exact: true }).click();
  await page
    .getByRole("menuitem", { name: edgeCases.name, exact: true })
    .click();
  await expect(page).toHaveURL(`/${edgeCases.id}/dashboard`);
  await expect(
    page.getByRole("button", { name: edgeCases.name, exact: true }),
  ).toBeVisible();
  await page.goto(`/${edgeCases.id}/accounts?tab=ASSET`);
  await scrollGridToRight(page);
  await expect(
    agGridCellByColId(
      agGridRowByText(page, "Unlisted investment (valuation unavailable)"),
      "assetClass",
    ),
  ).toHaveText("Alternative Investments");
  const unlisted = await prisma.account.findFirstOrThrow({
    where: {
      accountBookId: edgeCases.id,
      name: "Unlisted investment (valuation unavailable)",
    },
  });
  await page.goto(`/${edgeCases.id}/${unlisted.id}`);
  await expect(
    page.getByTitle("Asset Class: Alternative Investments", { exact: true }),
  ).toBeVisible();
  await page.goto(`/${edgeCases.id}/dashboard?period=2026-10`);
  await expect(
    page.getByRole("heading", { name: "October 2026" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /skipped because reference-currency balances were unavailable\./,
    ),
  ).toBeVisible();
});

test("the seeded CHF travel expense reveals the exact credit and balance on hover", async ({
  page,
}) => {
  const book = seededBook("edge-cases");
  const account = await prisma.account.findFirstOrThrow({
    where: { accountBookId: book.id, name: "Transfer account CHF" },
  });
  await page.goto(`/${book.id}/${account.id}`);
  const row = agGridRowByText(page, "Rounding demo: shared travel expense");
  await expect(row).toBeVisible();
  await scrollGridToRight(page);
  for (const [field, display, exact] of [
    ["credit", "394.50", "394.503"],
    ["balance", "915.49", "915.497"],
  ] as const) {
    const cell = agGridCellByColId(row, field);
    await expect(cell).toHaveText(display);
    await expect(cell).toHaveCSS("text-decoration-line", "underline");
    await expect(cell).toHaveCSS("text-decoration-style", "dotted");
    await cell.hover();
    await expect(page.locator(".ag-tooltip", { hasText: exact })).toBeVisible();
  }
});

test("the seeded Bitcoin fee transfer preserves acquisition basis through a later sale", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const household = seededBook("household");
  const source = await prisma.account.findFirstOrThrow({
    where: { accountBookId: household.id, name: "Bitcoin transfer source" },
  });
  const destination = await prisma.account.findFirstOrThrow({
    where: {
      accountBookId: household.id,
      name: "Bitcoin transfer destination",
    },
  });
  await page.goto(`/${household.id}/${destination.id}`);
  await expect(
    page.getByTitle("Asset Class: Digital Assets / Cryptocurrencies", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByTestId("account-gain-loss-realised")).toContainText(
    "200.00",
    { timeout: 60_000 },
  );
  await page
    .getByRole("button", { name: "View Calculation", exact: true })
    .click();
  const calculation = page.getByRole("dialog", {
    name: "Gain/Loss Calculation",
    exact: true,
  });
  const openLots = calculation.getByRole("grid").nth(1);
  await expect(openLots.getByRole("row")).toHaveCount(2);
  const lot = openLots.getByRole("row").nth(1);
  // 0.0059 BTC at the original CHF 100,000/BTC basis leaves CHF 590 of cost.
  await expect(lot.getByRole("gridcell").nth(1)).toHaveText("0.00590");
  await expect(lot.getByRole("gridcell").nth(2)).toHaveText(/100[’']000/);
  await expect(lot.getByRole("gridcell").nth(0)).toHaveText(
    formatUtcDateForLocale(new Date("2026-09-19Z"), "en-CH"),
  );
  const sale = calculation
    .getByRole("row")
    .filter({ hasText: "Bitcoin transfer demo: partial sale" });
  await expect(sale.getByRole("gridcell").nth(3)).toHaveText("-0.00400");
  await expect(sale.getByRole("gridcell").nth(6)).toHaveText("200.00");

  await page.goto(`/${household.id}/${source.id}`);
  await page
    .getByRole("button", { name: "View Calculation", exact: true })
    .click();
  const sourceCalculation = page.getByRole("dialog", {
    name: "Gain/Loss Calculation",
    exact: true,
  });
  const fee = sourceCalculation
    .getByRole("row")
    .filter({ hasText: "Bitcoin transfer demo: transfer with network fee" });
  await expect(fee).toHaveCount(1);
  await expect(fee.getByRole("gridcell").nth(3)).toHaveText("-0.00010");
  const balance = await prisma.booking.aggregate({
    where: { accountBookId: household.id, accountId: source.id },
    _sum: { value: true },
  });
  expect(balance._sum.value!.toString()).toBe("0");
});

test("archived synthetic accounts remain available for archive workflows", async ({
  page,
}) => {
  await page.goto(
    `/${seededBook("household").id}/accounts?tab=ASSET&mode=archived`,
  );
  await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();
  await agGridRowByText(page, "Zürcher Kantonalbank")
    .locator(".ag-group-contracted")
    .click();
  await expandArchivedGroups(page);
  await expect(agGridRowByText(page, "Closed bank account CHF")).toBeVisible();
  await scrollGridToRight(page);
  await expect(
    agGridCellByColId(
      agGridRowByText(page, "Closed bank account CHF"),
      "assetClass",
    ),
  ).toHaveText("Cash & Cash Equivalents / Bank Deposits");
  const archived = await prisma.account.findFirstOrThrow({
    where: {
      accountBookId: seededBook("household").id,
      name: "Closed bank account CHF",
    },
  });
  await page.goto(`/${seededBook("household").id}/${archived.id}`);
  await expect(
    page.getByTitle("Asset Class: Cash & Cash Equivalents / Bank Deposits", {
      exact: true,
    }),
  ).toBeVisible();
});

test("archived seed hierarchies are available in Accounts and Categories", async ({
  page,
}) => {
  const id = seededBook("household").id;
  for (const [tab, groups, item] of [
    ["BALANCE", ["Zürcher Kantonalbank"], "Closed bank account CHF"],
    ["BALANCE", [], "Repaid car loan CHF"],
    ["EQUITY-INCOME", ["Consulting"], "One-off project"],
    ["EQUITY-EXPENSE", ["Transportation", "Car"], "Fuel"],
  ] as const) {
    const isCategory = tab.startsWith("EQUITY-");
    await page.goto(
      `/${id}/accounts?tab=${tab}${isCategory ? "&mode=archived" : ""}`,
    );
    if (groups[0] && !isCategory)
      await agGridRowByText(page, groups[0])
        .locator(".ag-group-contracted")
        .click();
    if (!isCategory) {
      if (groups.length === 0) {
        // The root archive follows all real roots and may be virtualised out
        // of the DOM. Reveal it before querying or expanding its children.
        await page
          .locator(".ag-grid-viewport")
          .first()
          .evaluate((element) => {
            element.scrollTop = element.scrollHeight;
          });
        const archive = page.locator('[row-id="__archived__:root"]');
        await expect(archive).toBeVisible();
        const expander = archive.locator(".ag-group-contracted");
        if (await expander.isVisible()) await expander.click();
      } else {
        await expect(
          page.locator('[row-id^="__archived__:"]').first(),
        ).toBeVisible();
        await expandArchivedGroups(page);
      }
    }
    if (tab !== "BALANCE")
      for (const name of groups) {
        // A substring search for Car would also match Dental Care.
        const group = page.getByRole("gridcell", { name, exact: true });
        await expect(group).toBeVisible();
        const expander = group.locator(".ag-group-contracted");
        if (await expander.isVisible()) await expander.click();
      }
    await expect(agGridRowByText(page, item)).toBeVisible();
    await expect(agGridRowByText(page, "Former bank accounts")).toHaveCount(0);
  }
});

test("closed seed investments retain realised gains and losses in collapsed unified totals", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const accountBookId = seededBook("household").id;
  await page.setViewportSize({ width: 1920, height: 1080 });
  const groups = await prisma.accountGroup.findMany({
    where: { accountBookId },
  });
  const investments = groups.find((group) => group.name === "Investments")!;
  const shares = groups.find((group) => group.name === "Shares")!;
  const portfolio = groups.find(
    (group) => group.name === "Credit Suisse portfolio",
  )!;
  const equities = groups.find(
    (group) => group.parentGroupId === portfolio.id,
  )!;
  const holdings = await prisma.account.findMany({
    where: { accountBookId, groupId: equities.id },
  });
  await page.goto(`/${accountBookId}/accounts?tab=ASSET`);
  const archive = page.locator(
    `[row-id="__archived__:group:${investments.id}"]`,
  );
  await expect(archive).toHaveAttribute("aria-expanded", "false");
  // The settlement account spends USD 3,100 carried at CHF 0.90.
  // At the E2E quote of 0.50 this realises -1,240 CHF, plus 50 CHF on shares.
  const portfolioTotal = /^-1[’']190\.00$/;
  await expect(agGridCellByColId(archive, "realizedGainLoss")).toHaveText(
    portfolioTotal,
    { timeout: 60_000 },
  );
  await expect(agGridCellByColId(archive, "unrealizedGainLoss")).toHaveText(
    "0.00",
  );
  await expect(agGridCellByColId(archive, "totalGainLoss")).toHaveText(
    portfolioTotal,
  );
  await expect(
    agGridCellByColId(archive, "balanceInReferenceCurrency"),
  ).toHaveText("0.00");
  const parent = page.locator(`[row-id="${investments.id}"]`);
  const footer = agGridPinnedBottomRow(page);
  const fields = [
    "realizedGainLoss",
    "unrealizedGainLoss",
    "totalGainLoss",
    "balanceInReferenceCurrency",
  ];
  const before = await Promise.all(
    [parent, footer].flatMap((row) =>
      fields.map((field) => agGridCellByColId(row, field).innerText()),
    ),
  );
  await archive.locator(".ag-group-contracted").click();
  const portfolioRow = page.locator(`[row-id="${portfolio.id}"]`);
  await expect(agGridCellByColId(portfolioRow, "totalGainLoss")).toHaveText(
    portfolioTotal,
  );
  await portfolioRow.locator(".ag-group-contracted").click();
  const settlement = agGridRowByText(page, "Settlement account USD");
  await expect(agGridCellByColId(settlement, "realizedGainLoss")).toHaveText(
    /^-1[’']240\.00$/,
  );
  const equitiesRow = page.locator(`[row-id="${equities.id}"]`);
  await expect(agGridCellByColId(equitiesRow, "totalGainLoss")).toHaveText(
    "50.00",
  );
  await equitiesRow.locator(".ag-group-contracted").click();
  for (const [symbol, expected] of [
    ["AAPL", "150.00"],
    ["MSFT", "-100.00"],
  ]) {
    const row = page.locator(
      `[row-id="${holdings.find((holding) => holding.symbol === symbol)!.id}"]`,
    );
    await expect(agGridCellByColId(row, "realizedGainLoss")).toHaveText(
      expected,
    );
    await expect(agGridCellByColId(row, "unrealizedGainLoss")).toHaveText(
      "0.00",
    );
    await expect(agGridCellByColId(row, "totalGainLoss")).toHaveText(expected);
  }
  await page.locator(`[row-id="${shares.id}"] .ag-group-contracted`).click();
  const directArchive = page.locator(
    `[row-id="__archived__:group:${shares.id}"]`,
  );
  await expect(agGridCellByColId(directArchive, "totalGainLoss")).toHaveText(
    "20.00",
  );
  await directArchive.locator(".ag-group-contracted").click();
  await expect(
    agGridCellByColId(
      agGridRowByText(page, "Closed Apple position"),
      "totalGainLoss",
    ),
  ).toHaveText("20.00");
  const after = await Promise.all(
    [parent, footer].flatMap((row) =>
      fields.map((field) => agGridCellByColId(row, field).innerText()),
    ),
  );
  expect(after).toEqual(before);
  await archive.locator(".ag-group-expanded").click();
  const collapsed = await Promise.all(
    [parent, footer].flatMap((row) =>
      fields.map((field) => agGridCellByColId(row, field).innerText()),
    ),
  );
  expect(collapsed).toEqual(before);
});

test("the sample CSV imports into the configured synthetic bank account", async ({
  page,
}) => {
  const household = seededBook("household");
  await page.goto(`/${household.id}/${bankAccountId}/import-statement`);
  await expect(
    page.getByRole("heading", { name: "Import Statement" }),
  ).toBeVisible();
  await uploadStatementFile(page, {
    name: "synthetic-statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(generateStatementImportSample(today)),
  });
  await expect(page.getByText("0 of 3 ready")).toBeVisible();
  const descriptions = [
    "Demo statement groceries",
    "Demo statement restaurant abroad",
    "Demo statement freelance payment",
  ];
  const counterAccounts = ["Groceries", "Restaurants", "Freelance income"];
  for (let rowIndex = 0; rowIndex < descriptions.length; rowIndex += 1) {
    await expect(agGridRowByText(page, descriptions[rowIndex])).toBeVisible();
    await setGridAccountTreeCellValue({
      root: page,
      rowIndex,
      colId: "counterAccountId",
      accountName: counterAccounts[rowIndex],
    });
  }
  await expect(page.getByText("3 of 3 ready")).toBeVisible();
  await page.getByRole("button", { name: "Import Transactions" }).click();
  // The ledger consumes the transactionId scroll target after navigation.
  await expect(page).toHaveURL(
    (url) => url.pathname === `/${household.id}/${bankAccountId}`,
  );
  for (const description of descriptions) {
    await expect(agGridRowByText(page, description)).toBeVisible();
  }
  expect(
    await prisma.transaction.count({
      where: { accountBookId: household.id, description: { in: descriptions } },
    }),
  ).toBe(3);
});

test("Accounts progressively renders staging returns, retains completed rows on retry and finishes every loader", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2200, height: 1200 });
  const household = seededBook("household");
  // Isolate this lifecycle from earlier tests' complete summary cache.
  await prisma.$executeRaw`UPDATE "AccountBook" SET "periodCacheRevision" = gen_random_uuid() WHERE id = ${household.id}`;
  let summaryRequests = 0;
  let responses = 0,
    held = false,
    failNext = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/_serverFn/**", async (route) => {
    const payload =
      new URL(route.request().url()).searchParams.get("payload") ?? "";
    // Only return summaries have grouping without a detail target. Leave G/L
    // and balance requests in the browser so navigation cancels them normally.
    if (!payload.includes('"grouping"') || payload.includes('"target"')) {
      await route.continue();
      return;
    }
    summaryRequests++;
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('"workId"') && body.includes('"pending"')) {
      responses++;
      if (responses === 2) {
        held = true;
        await gate;
      } else if (failNext) {
        failNext = false;
        await route.abort();
        return;
      }
    }
    await route.fulfill({ response, body });
  });
  try {
    await page.goto(`/${household.id}/accounts`);
    await expect(
      page.getByRole("columnheader", { name: /^(TWR|MWR)$/ }),
    ).toHaveCount(0);
    const investments = agGridRowByText(page, "Investments");
    await expect(investments).toBeVisible();
    const expander = investments.locator(".ag-group-contracted");
    if (await expander.isVisible()) await expander.click();
    await scrollGridToRight(page);
    await expect.poll(() => held).toBe(true);
    const managed = agGridCellByColId(
      agGridRowByText(page, "Managed Portfolio CHF"),
      "account-return",
    );
    await expect(managed).toContainText("%");
    await expect(managed.getByRole("status")).toHaveCount(0);
    await expect(
      page.getByRole("status", { name: "Loading return" }).first(),
    ).toBeVisible();
    const basis = page.getByRole("combobox", {
      name: "Return Basis",
      exact: true,
    });
    const chooseBasis = async (name: "Annualized" | "Cumulative") => {
      await basis.click();
      await page.getByRole("option", { name, exact: true }).click();
      await expect(basis).toHaveValue(name);
    };
    await expect(basis).toHaveValue("Annualized");
    const completedText = await managed.innerText();
    const heldRequestCount = summaryRequests;
    await chooseBasis("Cumulative");
    await expect(managed).toContainText("%");
    await expect(managed.getByRole("status")).toHaveCount(0);
    await chooseBasis("Annualized");
    await expect(managed).toHaveText(completedText);
    expect(summaryRequests).toBe(heldRequestCount);
    failNext = true;
    release();
    await expect(
      page.getByText("Return could not be loaded. Please try again."),
    ).toBeVisible();
    await expect(managed).toHaveText(completedText);
    const failedRequestCount = summaryRequests;
    await chooseBasis("Cumulative");
    await expect(managed).toContainText("%");
    await chooseBasis("Annualized");
    await expect(managed).toHaveText(completedText);
    expect(summaryRequests).toBe(failedRequestCount);
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(
      page.getByRole("status", { name: "Loading return" }),
    ).toHaveCount(0, { timeout: 60_000 });
    await expect(
      page.getByText("Return could not be loaded. Please try again."),
    ).toHaveCount(0);
    const footer = agGridCellByColId(
      agGridPinnedBottomRow(page),
      "account-return",
    );
    await expect(footer).toContainText("%");
    const total = await footer.innerText();
    const grouping = page.getByRole("combobox", {
      name: "Group By",
      exact: true,
    });
    await grouping.click({ timeout: 10_000 });
    await page
      .getByRole("option", { name: "Asset Class", exact: true })
      .click();
    await expect(grouping).toHaveValue("Asset Class");
    await expect(
      page.getByRole("status", { name: "Loading return" }),
    ).toHaveCount(0, { timeout: 60_000 });
    await expect(
      agGridCellByColId(agGridPinnedBottomRow(page), "account-return"),
    ).toHaveText(total);
    await footer.getByRole("button").click();
    const calculation = page.getByRole("dialog", {
      name: "Return Calculation",
      exact: true,
    });
    await expect(
      calculation.getByRole("heading", { name: "Valuations" }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(
      calculation.getByRole("columnheader", { name: "TWR Factor" }),
    ).toHaveCount(0);
    await expect(
      calculation.getByText(/Return uses the money-weighted method/),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(calculation).not.toBeVisible();
    const completeRequestCount = summaryRequests;
    await chooseBasis("Cumulative");
    await expect(footer).toContainText("%");
    const cumulativeTotal = await footer.innerText();
    expect(summaryRequests).toBe(completeRequestCount);
    await page.reload();
    await expect(basis).toHaveValue("Cumulative");
    await scrollGridToRight(page);
    await expect(
      page.getByRole("status", { name: "Loading return" }),
    ).toHaveCount(0);
    await expect(
      agGridCellByColId(agGridPinnedBottomRow(page), "account-return"),
    ).toHaveText(cumulativeTotal);
    const managedAccount = await prisma.account.findFirstOrThrow({
      where: { accountBookId: household.id, name: "Managed Portfolio CHF" },
      select: { id: true },
    });
    await page.goto(`/${household.id}/${managedAccount.id}`);
    await expect(basis).toHaveValue("Cumulative");
    await expect(
      page.getByRole("heading", { name: "Return Since Start (Cumulative)" }),
    ).toBeVisible();
    await chooseBasis("Annualized");
    await expect(
      page.getByRole("heading", { name: "Return Since Start (Annualized)" }),
    ).toBeVisible();
    await page.goto(`/${household.id}/accounts?grouping=assetClass`);
    await expect(basis).toHaveValue("Annualized");
    await scrollGridToRight(page);
    await expect(
      agGridCellByColId(agGridPinnedBottomRow(page), "account-return"),
    ).toHaveText(total);
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});
