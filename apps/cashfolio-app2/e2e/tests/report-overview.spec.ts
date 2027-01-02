import { agGridRowByText } from "../support/grid";
import {
  createReportPageSessionState,
  doubleClickBreakdownLeafUntilLedgerNavigation,
  seedReportPageSessionState,
} from "../support/report-page";
import {
  seedDatabase,
  seedAssetAccountWithMissingReferenceBalance,
  seedThreeBookingSplitTransaction,
  type SeededData,
} from "../support/db";
import { expect, test } from "../support/fixtures";
import { clickPeriodStepUntilQueryMatches } from "../support/period-navigation";
import { selectSegmentedControlOption } from "../support/segmented-control";

let seeded: SeededData;

test.beforeAll(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });
});

test("report page shows KPI waterfall and updated income/expenses wording", async ({
  page,
}) => {
  await page.goto(`/${seeded.accountBookId}/dashboard?period=2026-04`);
  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();

  const waterfallHeading = page.getByRole("heading", {
    name: "Contribution to Total Return",
  });
  await expect(waterfallHeading).toBeVisible();
  const waterfallCard = waterfallHeading.locator(
    "xpath=ancestor::*[self::section or self::article or self::div][.//canvas][1]",
  );
  await expect(waterfallCard.locator("canvas")).toBeVisible();

  await expect(page.getByText("Total Income")).toHaveCount(0);
  await expect(page.getByText("Total Expenses")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Gains/Losses Breakdown" }),
  ).toBeVisible();

  await expect(page.getByText("Income").first()).toBeVisible();
  await expect(page.getByText("Expenses").first()).toBeVisible();
  const breakdownTypeControl = page.getByRole("radiogroup", {
    name: "Breakdown Type",
  });
  await expect(breakdownTypeControl).toBeVisible();
  await expect(
    breakdownTypeControl.getByRole("radio", { name: "Expenses" }),
  ).toBeChecked();
  await expect(
    page.getByText("Top-level groups for expenses in the selected period"),
  ).toBeVisible();

  await expect(
    page.getByText(
      /How Income, Expenses, and (Gain|Loss) lead to Total Return/,
    ),
  ).toBeVisible();

  await expect(page.getByText("As of period end (last day)")).toBeVisible();

  const parseStatCardAmount = async (
    metric: "netWorth" | "assets" | "liabilities",
    label: string,
  ) => {
    const card = page.getByTestId(`period-stat-card-${metric}`);
    await expect(card.getByText(label, { exact: true })).toBeVisible();
    // The accounting identity holds at currency precision, before display rounding.
    const valueText = (await card.getAttribute("aria-label")) ?? "";
    const numericMatch = valueText.match(/-?\d[\d'’,.\s]*/);
    if (!numericMatch) {
      throw new Error(`Could not parse stat amount from "${valueText}"`);
    }

    const parsedMagnitude = Number(
      numericMatch[0]
        .trim()
        .replace(/[’'\s]|[.,](?=\d{3}\b)/g, "")
        .replace(",", "."),
    );
    const isNegative = valueText.includes("-") || valueText.includes("−");

    return isNegative ? -Math.abs(parsedMagnitude) : parsedMagnitude;
  };

  const netWorth = await parseStatCardAmount("netWorth", "Net Worth");
  const assets = await parseStatCardAmount("assets", "Assets");
  const liabilities = await parseStatCardAmount("liabilities", "Liabilities");

  expect(Math.abs(netWorth - (assets - liabilities))).toBeLessThan(0.01);
});

test("period allocation shows partial-data warning when valuation is missing", async ({
  page,
}) => {
  await seedAssetAccountWithMissingReferenceBalance({
    accountBookId: seeded.accountBookId,
    counterAccountId: seeded.cashAccount.id,
  });

  await page.goto(`/${seeded.accountBookId}/dashboard?period=2026-04`);
  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();
  await expect(
    page.getByText(
      /skipped because reference-currency balances were unavailable\./,
    ),
  ).toBeVisible();
});

test("period breakdown account leaf drilldown opens ledger with period filter", async ({
  page,
}) => {
  const period = "2026-04";
  const seedDescription = "E2E Period Ledger Drilldown Seed";

  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: seedDescription,
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.expenseAccount.id, seeded.savingsAccount.id],
    date: "2026-04-07T00:00:00.000Z",
  });

  await seedReportPageSessionState({
    page,
    accountBookId: seeded.accountBookId,
    state: createReportPageSessionState({
      drillPathByBreakdown: {
        expense: [
          `group:${seeded.equityGroupId}`,
          `group:${seeded.expenseGroupId}`,
        ],
        income: [],
      },
    }),
  });

  await page.goto(`/${seeded.accountBookId}/dashboard?period=${period}`);

  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();
  await expect(
    page.getByText(
      "Double-click a group to drill down, or an account to open ledger.",
    ),
  ).toBeVisible();

  await doubleClickBreakdownLeafUntilLedgerNavigation({
    page,
    accountBookId: seeded.accountBookId,
    accountId: seeded.expenseAccount.id,
    period,
  });

  await expect
    .poll(() => {
      const url = new URL(page.url());
      return {
        path: url.pathname,
        period: url.searchParams.get("period"),
      };
    })
    .toEqual({
      path: `/${seeded.accountBookId}/${seeded.expenseAccount.id}`,
      period,
    });
  await expect(page.getByTestId("period-picker-trigger")).toContainText(
    "April 2026",
  );
  await expect(agGridRowByText(page, seedDescription)).toBeVisible();
});

test("report page persists card state, drill state, and table expansion across refresh", async ({
  page,
}) => {
  const period = "2026-04";

  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Period Persistence Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.expenseAccount.id, seeded.savingsAccount.id],
    date: "2026-04-07T00:00:00.000Z",
  });

  await page.goto(`/${seeded.accountBookId}/dashboard?period=${period}`);
  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();

  const breakdownTypeControl = page.getByRole("radiogroup", {
    name: "Breakdown Type",
  });
  await selectSegmentedControlOption(breakdownTypeControl, "Expenses");

  const breakdownChartTypeControl = page.getByRole("radiogroup", {
    name: "Breakdown Chart Type",
  });
  await selectSegmentedControlOption(breakdownChartTypeControl, "Bar");

  const breakdownChart = page.getByTestId("period-breakdown-chart");
  await expect(breakdownChart).toBeVisible();
  await breakdownChart.dblclick({ force: true });
  await expect(
    page.getByText("Drilled expense groups in the selected period"),
  ).toBeVisible();

  await selectSegmentedControlOption(breakdownChartTypeControl, "Table");
  await expect(page.getByTestId("period-breakdown-table")).toBeVisible();

  const breakdownTable = page.getByTestId("period-breakdown-table");
  await breakdownTable.locator(".ag-group-expanded").first().click();
  await expect(agGridRowByText(page, seeded.expenseAccount.name)).toHaveCount(
    0,
  );

  await selectSegmentedControlOption(breakdownTypeControl, "Income");
  await expect(
    page.getByRole("heading", { name: "Income Breakdown" }),
  ).toBeVisible();

  const allocationTypeControl = page.getByRole("radiogroup", {
    name: "Allocation Type",
  });
  await selectSegmentedControlOption(allocationTypeControl, "Liabilities");

  const allocationChartTypeControl = page.getByRole("radiogroup", {
    name: "Allocation Chart Type",
  });
  await selectSegmentedControlOption(allocationChartTypeControl, "Table");
  await expect(
    allocationChartTypeControl.getByRole("radio", { name: "Table" }),
  ).toBeChecked();

  const gainsLossesChartTypeControl = page.getByRole("radiogroup", {
    name: "Gains/Losses Chart Type",
  });
  await selectSegmentedControlOption(gainsLossesChartTypeControl, "Table");
  await expect(
    gainsLossesChartTypeControl.getByRole("radio", { name: "Table" }),
  ).toBeChecked();
  await selectSegmentedControlOption(gainsLossesChartTypeControl, "Waterfall");
  await expect(
    gainsLossesChartTypeControl.getByRole("radio", { name: "Waterfall" }),
  ).toBeChecked();

  await page.reload();
  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();

  await expect(
    breakdownTypeControl.getByRole("radio", { name: "Income" }),
  ).toBeChecked();
  await expect(
    breakdownChartTypeControl.getByRole("radio", { name: "Table" }),
  ).toBeChecked();
  await expect(
    allocationTypeControl.getByRole("radio", { name: "Liabilities" }),
  ).toBeChecked();
  await expect(
    allocationChartTypeControl.getByRole("radio", { name: "Table" }),
  ).toBeChecked();
  await expect(
    gainsLossesChartTypeControl.getByRole("radio", { name: "Waterfall" }),
  ).toBeChecked();

  await selectSegmentedControlOption(breakdownTypeControl, "Expenses");
  await expect(
    breakdownTable.getByRole("columnheader", {
      name: "Trailing Monthly Average",
    }),
  ).toBeVisible();
  await expect(
    breakdownTable.locator(".ag-group-contracted").first(),
  ).toBeVisible();
  await expect(agGridRowByText(page, seeded.expenseAccount.name)).toHaveCount(
    0,
  );
  await selectSegmentedControlOption(breakdownChartTypeControl, "Bar");
  await expect(
    page.getByText("Drilled expense groups in the selected period"),
  ).toBeVisible();
});

test("compares metrics in expanded History without changing the report or its drill actions", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/dashboard?period=2026-04`;
  await page.goto(source);
  const history = page.getByRole("region", { name: "Monthly History" });
  await history.getByRole("button", { name: "Expand Chart" }).click();
  await history.getByRole("button", { name: "Compare Metrics" }).click();
  const dialog = page.getByRole("dialog", { name: "Compare Metrics" });
  await dialog.getByRole("button", { name: "Income vs. Expenses" }).click();
  await dialog.getByRole("button", { name: "Apply" }).click();
  const picker = history.getByRole("combobox", { name: "Explore Period" });
  await picker.selectOption("2026-04");
  await expect(history.getByRole("status")).toContainText(/Income.*Expenses/);
  await expect(
    history.getByRole("button", { name: "Dashboard", exact: true }),
  ).toHaveCount(0);
  await expect(page).toHaveURL(source);
  await history.getByRole("button", { name: "Restore Chart" }).click();
  await expect(picker).toHaveValue("2026-04");
  await history.getByRole("button", { name: "Stop Comparing" }).click();
  await expect(history.getByRole("textbox", { name: "Metric" })).toHaveValue(
    "Total Return",
  );
});

test("period picker keeps monthly history and the selected metric when switching to a year", async ({
  page,
}) => {
  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Period Min Date Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2017-01-07T00:00:00.000Z",
  });

  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Period Selected Date Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2025-04-07T00:00:00.000Z",
  });

  await page.goto(`/${seeded.accountBookId}/dashboard?period=2025-04`);
  await expect(page.getByRole("heading", { name: "April 2025" })).toBeVisible();

  const periodPickerTrigger = page.getByTestId("period-picker-trigger");
  await expect(periodPickerTrigger).toContainText("April 2025");

  const openPeriodPicker = async (pickerTestId: string) => {
    const picker = page.getByTestId(pickerTestId);
    await periodPickerTrigger.click();

    await page.getByRole("button", { name: "Select Another Period" }).click();
    await expect(picker).toBeVisible();
    return picker;
  };

  const history = page.getByRole("region", { name: "Monthly History" });
  await expect(history.locator("canvas").first()).toBeVisible();
  await expect(history.getByText("Yearly", { exact: true })).toBeVisible();
  await page.getByTestId("period-stat-card-netWorth").click();
  await expect(history.getByLabel("Metric")).toHaveValue("Net Worth");
  const monthPicker = await openPeriodPicker("period-month-picker");
  await expect(
    monthPicker.getByRole("button", { name: "April 2025" }),
  ).toBeVisible();

  const periodModeControl = page.getByRole("radiogroup", {
    name: "Period Mode",
  });
  const monthlyUrl = page.url();
  await periodModeControl.getByText("Years", { exact: true }).click();
  const year = page
    .getByTestId("period-year-picker")
    .getByRole("button", { name: "2025" });
  await expect(year).toBeVisible();
  await expect(page).toHaveURL(monthlyUrl);
  await expect(periodPickerTrigger).toHaveText("April 2025");
  await year.click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(periodPickerTrigger).toHaveText("2025");

  await expect(history.locator("canvas").first()).toBeVisible();
  await expect(history.getByLabel("Metric")).toHaveValue("Net Worth");
  await history.getByText("Yearly", { exact: true }).click();
  const yearly = page.getByRole("region", { name: "Yearly History" });
  await expect(
    yearly.getByText("Closing Balance", { exact: true }),
  ).toBeVisible();
  await expect(yearly.getByText("Previous Year", { exact: true })).toHaveCount(
    0,
  );
  await expect(yearly.getByLabel("Metric")).toHaveValue("Net Worth");
  await expect(yearly.locator("canvas").first()).toBeVisible();
  await yearly.getByText("Monthly", { exact: true }).click();
  await expect(history.getByLabel("Metric")).toHaveValue("Net Worth");

  const yearPicker = await openPeriodPicker("period-year-picker");
  await expect(
    yearPicker.getByRole("button", { name: "2025" }),
  ).toHaveAttribute("data-selected", "true");
});

test("changing to a single month keeps Expenses below the pinned header as History reloads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 540 });
  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Dashboard Scroll Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2025-02-07T00:00:00.000Z",
  });
  await page.goto(`/${seeded.accountBookId}/dashboard?period=12m-2026-04`);
  const history = page.getByRole("region", { name: "Monthly History" });
  await expect(history.locator("canvas").first()).toBeVisible();
  const expenses = page.getByRole("heading", { name: "Expenses Breakdown" });
  const picker = page.getByTestId("period-picker-trigger");
  await expenses.evaluate((element) => {
    window.scrollBy(0, element.getBoundingClientRect().top - 96);
  });
  await expect(picker).toBeInViewport();
  await picker.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  await page
    .getByTestId("period-month-picker")
    .getByRole("button", { name: "April 2026" })
    .click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(picker).toHaveText("April 2026");
  await expect(history.locator("canvas").first()).toBeVisible();
  await expect(history.getByText("Yearly", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      expenses.evaluate((element) =>
        Math.abs(element.getBoundingClientRect().top - 96),
      ),
    )
    .toBeLessThanOrEqual(2);
  await page.getByRole("button", { name: "Previous Period" }).click();
  await expect(picker).toHaveText("March 2026");
  await expect(expenses).toBeInViewport();
});

test("period previous/next controls update the period query parameter", async ({
  page,
}) => {
  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Period Step March Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2026-03-07T00:00:00.000Z",
  });

  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Period Step April Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2026-04-07T00:00:00.000Z",
  });

  await page.goto(`/${seeded.accountBookId}/dashboard?period=2026-04`);
  await expect(page.getByRole("heading", { name: "April 2026" })).toBeVisible();

  const periodPickerTrigger = page.getByTestId("period-picker-trigger");
  await expect(periodPickerTrigger).toContainText("April 2026");

  await clickPeriodStepUntilQueryMatches({
    page,
    buttonName: "Previous Period",
    expectedPeriod: "2026-03",
  });
  await expect(periodPickerTrigger).toContainText("March 2026");

  await clickPeriodStepUntilQueryMatches({
    page,
    buttonName: "Next Period",
    expectedPeriod: "2026-04",
  });
  await expect(periodPickerTrigger).toContainText("April 2026");
});

test("Previous and Next keep July to June together", async ({ page }) => {
  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    description: "E2E Prior July Seed",
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.savingsAccount.id, seeded.expenseAccount.id],
    date: "2024-06-07T00:00:00.000Z",
  });
  const path = "/" + seeded.accountBookId + "/dashboard?period=";
  await page.goto(path + "2026-06");
  const periodPickerTrigger = page.getByTestId("period-picker-trigger");
  await periodPickerTrigger.click();
  await page.getByRole("button", { name: "Select Another Period" }).click();
  const grid = page.getByTestId("period-month-picker");
  await grid.getByRole("button", { name: "July 2025" }).click();
  await grid.getByRole("button", { name: "June 2026" }).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page).toHaveURL(path + "12m-2026-06");
  await expect(periodPickerTrigger).toHaveText("Jul 2025 – Jun 2026");
  await page.getByRole("button", { name: "Previous Period" }).click();
  await expect(page).toHaveURL(path + "12m-2025-06");
  await expect(periodPickerTrigger).toHaveText("Jul 2024 – Jun 2025");
  await page.getByRole("button", { name: "Next Period" }).click();
  await expect(page).toHaveURL(path + "12m-2026-06");
  await expect(periodPickerTrigger).toHaveText("Jul 2025 – Jun 2026");
});

test("Dashboard loads earlier balance points and restores the native range on Back", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/dashboard?period=2025-06`;
  await page.goto(source);
  const history = page.getByRole("region", { name: "Monthly History" });
  await page.getByTestId("period-stat-card-netWorth").click();
  await expect(history.getByLabel("Metric")).toHaveValue("Net Worth");
  const picker = history.getByRole("combobox", { name: "Explore Period" });
  const toolbar = history.getByRole("toolbar", { name: "History Range" });
  await expect(toolbar.getByRole("button", { name: "Report" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  const threeYears = toolbar.getByRole("button", { name: "3Y" });
  await threeYears.click();
  await expect(picker.locator('option[value="2022-07"]')).toHaveText(
    "July 2022",
  );
  await expect(threeYears).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(source);
  await picker.selectOption("2022-07");
  await history.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page).toHaveURL(
    `/${seeded.accountBookId}/dashboard?period=2022-07`,
  );
  await page.goBack();
  await expect(page).toHaveURL(source);
  await expect(threeYears).toHaveAttribute("aria-current", "true");
  await expect(picker).toHaveValue("2022-07");
  await expect(picker).toBeFocused();
});
