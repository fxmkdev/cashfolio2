import { createId } from "@paralleldrive/cuid2";
import { defaultStringifySearch } from "@tanstack/react-router";
import { selectSegmentedControlOption } from "../support/segmented-control";
import {
  agGridRowByText,
  clickGridRowSelectionCheckbox,
} from "../support/grid";
import { prisma } from "../support/db-client";
import {
  seedDatabase,
  seedThreeBookingSplitTransaction,
  type SeededData,
} from "../support/db";
import { expect, test, type Page } from "../support/fixtures";

let seeded: SeededData;
let incomeId: string;
let archivedId: string;
let openingId: string;
let gainLossId: string;
let distantAccountId: string;
let archivedFinancialAccountId: string;

test.beforeAll(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });
  const branch = await prisma.accountGroup.create({
    data: {
      id: createId(),
      accountBookId: seeded.accountBookId,
      name: "E2E Other Bank",
      type: "BALANCE",
    },
  });
  for (const isActive of [true, false]) {
    const account = await prisma.account.create({
      data: {
        id: createId(),
        accountBookId: seeded.accountBookId,
        name: isActive
          ? "E2E Travel Account"
          : "E2E Archived Financial Account",
        type: "BALANCE",
        groupId: branch.id,
        unit: "CURRENCY",
        currency: "CHF",
        isActive,
      },
    });
    if (isActive) distantAccountId = account.id;
    else archivedFinancialAccountId = account.id;
  }
  async function category(
    name: string,
    subtype: "INCOME" | "EXPENSE" | "OPENING_BALANCES" | "GAIN_LOSS",
    isActive = true,
  ) {
    return prisma.account.create({
      data: {
        id: createId(),
        accountBookId: seeded.accountBookId,
        name,
        type: "EQUITY",
        equityAccountSubtype: subtype,
        isActive,
      },
    });
  }
  incomeId = (await category("E2E Navigation Salary", "INCOME")).id;
  archivedId = (await category("E2E Navigation Retired", "EXPENSE", false)).id;
  openingId = (await category("E2E Navigation Opening", "OPENING_BALANCES")).id;
  gainLossId = (
    await prisma.account.findFirstOrThrow({
      where: {
        accountBookId: seeded.accountBookId,
        equityAccountSubtype: "GAIN_LOSS",
      },
    })
  ).id;
  for (const [first, second, description] of [
    [seeded.cashAccount.id, seeded.expenseAccount.id, "E2E Navigation Expense"],
    [seeded.expenseAccount.id, incomeId, "E2E Navigation Reclassification"],
  ]) {
    await prisma.transaction.create({
      data: {
        id: createId(),
        accountBookId: seeded.accountBookId,
        description,
        bookings: {
          create: [first, second].map((accountId, index) => ({
            id: createId(),
            accountId,
            description,
            date: new Date("2026-01-15T00:00:00Z"),
            unit: "CURRENCY",
            currency: "CHF",
            value:
              (index === 0 ? -1 : 1) *
              (description.endsWith("Reclassification") ? 25 : 50),
            sortOrder: index,
          })),
        },
      },
    });
  }
});

async function expectNoSelectedSection(page: Page) {
  for (const name of [
    "Accounts",
    "Transactions",
    "Report",
    "History",
    "Settings",
  ]) {
    await expect(
      page.getByRole("link", { name, exact: true }),
    ).not.toHaveAttribute("data-active", "true");
  }
}

for (const period of ["2026-01", "2026", undefined]) {
  test(`account switching preserves ${period ?? "All Periods"} across siblings, branches and browser history`, async ({
    page,
  }) => {
    const search = defaultStringifySearch({ period });
    const source = `/${seeded.accountBookId}/${seeded.cashAccount.id}${search}#activity`;
    await page.goto(source);
    const switcher = page.getByRole("button", { name: /^Switch Account:/ });
    const searchInput = page.getByRole("combobox", { name: "Search Accounts" });
    await expect(switcher).toHaveAccessibleName(
      `Switch Account: ${seeded.cashAccount.name}`,
    );
    await userSwitchToSibling();
    await expect(page).toHaveURL(
      `/${seeded.accountBookId}/${seeded.savingsAccount.id}${search}`,
    );
    await expect(switcher).toHaveAccessibleName(
      `Switch Account: ${seeded.savingsAccount.name}`,
    );
    await page.goBack();
    await expect(page).toHaveURL(source);
    await expect(switcher).toHaveAccessibleName(
      `Switch Account: ${seeded.cashAccount.name}`,
    );
    const row = agGridRowByText(page, "E2E Navigation Expense");
    await clickGridRowSelectionCheckbox(row);
    await expect(
      page.getByRole("toolbar", { name: "Selected Row Actions" }),
    ).toBeVisible();
    await switcher.click();
    await expect(
      page.getByRole("option", { name: "E2E Travel Account", exact: true }),
    ).toHaveCount(0);
    await expect(searchInput).toBeFocused();
    await searchInput.fill(" other bank / e2e travel ");
    await page
      .getByRole("option", { name: "E2E Travel Account", exact: true })
      .click();
    await expect(page).toHaveURL(
      `/${seeded.accountBookId}/${distantAccountId}${search}`,
    );
    await expect(
      page.getByRole("toolbar", { name: "Selected Row Actions" }),
    ).toHaveCount(0);
    await switcher.click();
    await expect(
      page.getByRole("option", { name: "E2E Travel Account", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await searchInput.fill("E2E Archived Financial Account");
    await expect(
      page.getByText("No accounts found", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", {
        name: "E2E Archived Financial Account",
        exact: true,
      }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goBack();
    await expect(page).toHaveURL(source);

    async function userSwitchToSibling() {
      await switcher.click();
      await expect(
        page.getByRole("option", {
          name: seeded.cashAccount.name,
          exact: true,
        }),
      ).toHaveAttribute("aria-selected", "true");
      await page
        .getByRole("option", {
          name: seeded.savingsAccount.name,
          exact: true,
        })
        .click();
    }
  });
}

test("an archived ledger offers only active destinations and preserves its period", async ({
  page,
}) => {
  await page.goto(
    `/${seeded.accountBookId}/${archivedFinancialAccountId}?period=2026-01`,
  );
  const switcher = page.getByRole("button", {
    name: "Switch Account: E2E Archived Financial Account",
    exact: true,
  });
  await expect(
    page.getByRole("heading", {
      name: "E2E Archived Financial Account",
      exact: true,
    }),
  ).toBeVisible();
  await switcher.click();
  const options = page.getByRole("listbox", { name: "Accounts" });
  await expect(options.locator('[aria-selected="true"]')).toHaveCount(0);
  const search = page.getByRole("combobox", { name: "Search Accounts" });
  await search.fill("E2E Archived Financial Account");
  await expect(
    page.getByText("No accounts found", { exact: true }),
  ).toBeVisible();
  await search.fill(seeded.savingsAccount.name);
  await page
    .getByRole("option", { name: seeded.savingsAccount.name, exact: true })
    .click();
  await expect(page).toHaveURL(
    `/${seeded.accountBookId}/${seeded.savingsAccount.id}?period=2026-01`,
  );
});

test("counterparty navigation preserves the immediate source across filters, reload and history", async ({
  page,
}) => {
  const cashUrl = `/${seeded.accountBookId}/${seeded.cashAccount.id}?period=2026-01#activity`;
  await page.goto(cashUrl);
  await expect(
    page.getByRole("link", { name: "Accounts", exact: true }),
  ).toHaveAttribute("data-active", "true");
  await page
    .getByRole("link", { name: seeded.expenseAccount.name, exact: true })
    .first()
    .click();
  await expectNoSelectedSection(page);
  await expect(
    page.getByText("Expense Category", { exact: true }),
  ).toBeVisible();
  const backToCash = page.getByRole("link", {
    name: `Back to ${seeded.cashAccount.name}`,
  });
  await expect(backToCash).toHaveAttribute("href", cashUrl);
  await page.reload();
  await expect(backToCash).toBeVisible();
  await page
    .getByRole("button", { name: "Previous Period", exact: true })
    .click();
  await expect(backToCash).toBeVisible();
  await backToCash.click();
  await expect(page).toHaveURL(cashUrl);
  await page.goForward();
  await expect(backToCash).toBeVisible();
  // The forward entry precedes the period change and includes January's links.
  await page
    .getByRole("link", { name: "E2E Navigation Salary", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("link", { name: `Back to ${seeded.expenseAccount.name}` }),
  ).toBeVisible();
  await expect(
    page.getByText("Income Category", { exact: true }),
  ).toBeVisible();
  await expectNoSelectedSection(page);
  await page
    .getByRole("link", { name: `Back to ${seeded.expenseAccount.name}` })
    .click();
  await expect(backToCash).toBeVisible();
});

test("direct category and system visits have neutral navigation and only editable categories can be managed", async ({
  page,
}) => {
  for (const [id, badge, menu] of [
    [openingId, "System Account", "Account Actions"],
    [gainLossId, "System-Managed Category", "Category Actions"],
    [archivedId, "Expense Category", "Category Actions"],
  ]) {
    await page.goto(`/${seeded.accountBookId}/${id}`);
    await expect(
      page.getByRole("button", { name: /^Switch Account:/ }),
    ).toHaveCount(0);
    await expect(page.getByText(badge, { exact: true })).toBeVisible();
    await expectNoSelectedSection(page);
    await expect(page.getByRole("link", { name: /^Back to/ })).toHaveCount(0);
    await page.getByRole("button", { name: menu, exact: true }).click();
    if (id === archivedId) {
      await page
        .getByRole("menuitem", { name: "Manage Category", exact: true })
        .click();
      await expect(page).toHaveURL(
        new RegExp(
          `/settings/categories\\?tab=EQUITY-EXPENSE&showArchived=true$`,
        ),
      );
      await expect(
        page.getByRole("checkbox", { name: "Show Archived" }),
      ).toBeChecked();
      await expect(
        page.getByRole("link", { name: "Settings", exact: true }),
      ).toHaveAttribute("data-active", "true");
    } else {
      await expect(
        page.getByRole("menuitem", { name: "Manage Category", exact: true }),
      ).toHaveCount(0);
    }
  }
});

test("transaction links return to the original transaction period", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/transactions?period=2026-01`;
  await page.goto(source);
  await page
    .getByRole("link", { name: seeded.expenseAccount.name, exact: true })
    .first()
    .click();
  const back = page.getByRole("link", { name: "Back to Transactions" });
  await expect(back).toHaveAttribute("href", source);
  await expectNoSelectedSection(page);
  await back.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(source);
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [1280, 390]) {
    test(`ledger return context ${colorScheme} ${width}px`, async ({
      page,
    }, testInfo) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(
        `/${seeded.accountBookId}/${seeded.cashAccount.id}?period=2026-01`,
      );
      await page
        .getByRole("link", { name: seeded.expenseAccount.name, exact: true })
        .first()
        .click();
      await expect(
        page.getByRole("link", { name: `Back to ${seeded.cashAccount.name}` }),
      ).toBeVisible();
      await expect(
        page.getByText("Expense Category", { exact: true }),
      ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath("category-ledger.png"),
        animations: "disabled",
      });
    });
  }
}

test.describe("category ledger on touchscreens", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("tapping Open Ledger returns to the archived expenses list", async ({
    page,
  }) => {
    const source = `/${seeded.accountBookId}/settings/categories?tab=EQUITY-EXPENSE&showArchived=true`;
    await page.goto(source);
    const open = page.getByRole("button", {
      name: "Open Ledger E2E Navigation Retired",
    });
    await expect(page.locator(".actions-cell").filter({ has: open })).toHaveCSS(
      "opacity",
      "1",
    );
    await open.tap();
    await expect(page).toHaveURL(`/${seeded.accountBookId}/${archivedId}`);
    await page.getByRole("link", { name: "Back to Categories" }).click();
    await expect(page).toHaveURL(source);
    await expect(open).toBeVisible();
  });
});

test("income category management retains its tab and fresh archive default", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/settings/categories?tab=EQUITY-INCOME&showArchived=false`;
  await page.goto(source);
  await agGridRowByText(page, "E2E Navigation Salary").dblclick();
  const back = page.getByRole("link", { name: "Back to Categories" });
  await expect(back).toHaveAttribute("href", source);
  await expectNoSelectedSection(page);
  await page
    .getByRole("button", { name: "Category Actions", exact: true })
    .click();
  await page
    .getByRole("menuitem", { name: "Manage Category", exact: true })
    .click();
  await expect(page).toHaveURL(source);
  await expect(
    page.getByRole("checkbox", { name: "Show Archived" }),
  ).not.toBeChecked();
});

test("report category drilldown returns to the selected report period", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/report?period=2026-01`;
  await page.goto(source);
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Breakdown Type", exact: true }),
    "Expenses",
  );
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Breakdown Chart Type", exact: true }),
    "Table",
  );
  const table = page.getByTestId("period-breakdown-table");
  await expect(table).toBeVisible();
  await expect(
    table.getByRole("columnheader", { name: "Trailing Monthly Average" }),
  ).toBeVisible();
  const group = table
    .locator(".ag-row")
    .filter({ hasText: "E2E Expenses" })
    .first();
  const expand = group.locator(".ag-group-contracted").first();
  if (await expand.isVisible()) await expand.click();
  await table.getByText(seeded.expenseAccount.name, { exact: true }).dblclick();
  const back = page.getByRole("link", { name: "Back to Report" });
  await expect(back).toHaveAttribute("href", source);
  await expectNoSelectedSection(page);
  await back.click();
  await expect(page).toHaveURL(source);
});

test("browser Back restores the multi-year unit, category table and expanded path from an actual ledger", async ({
  page,
}) => {
  const description = "E2E complete years split";
  await seedThreeBookingSplitTransaction({
    accountBookId: seeded.accountBookId,
    currentAccountId: seeded.cashAccount.id,
    debitAccountIds: [seeded.expenseAccount.id, seeded.savingsAccount.id],
    date: "2025-12-31T00:00:00.000Z",
    description,
  });
  const source = `/${seeded.accountBookId}/report?period=5y-2025`;
  await page.goto(source);
  const unit = page.getByRole("combobox", { name: "Show As" });
  await expect(unit).toHaveValue("Annual Average");
  const trigger = page.getByTestId("period-picker-trigger");
  await page.getByRole("button", { name: "Previous Period" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "5 Years", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "10 Years", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(source);
  await unit.click();
  await page
    .getByRole("option", { name: "Monthly Average", exact: true })
    .click();
  await selectSegmentedControlOption(
    page.getByRole("radiogroup", { name: "Breakdown Chart Type", exact: true }),
    "Table",
  );
  const table = page.getByTestId("period-breakdown-table");
  const group = table.locator(`[row-id="group:${seeded.expenseGroupId}"]`);
  await group.locator(".ag-group-contracted:visible").click();
  const leaf = table.locator(`[row-id="account:${seeded.expenseAccount.id}"]`);
  await expect(
    leaf.getByRole("button", { name: /100\.00 over 60 months/ }),
  ).toContainText("1.67");
  await leaf.getByText(seeded.expenseAccount.name, { exact: true }).dblclick();
  await expect(page).toHaveURL(
    `/${seeded.accountBookId}/${seeded.expenseAccount.id}?period=5y-2025`,
  );
  await expect(page.getByTestId("period-picker-trigger")).toContainText(
    "Period Totals · 2021–2025",
  );
  await expect(agGridRowByText(page, description)).toContainText("100.00");
  await page.goBack();
  await expect(page).toHaveURL(source);
  await expect(unit).toHaveValue("Monthly Average");
  await expect(group.locator(".ag-group-expanded:visible")).toBeVisible();
  await expect(
    leaf.getByRole("button", { name: /100\.00 over 60 months/ }),
  ).toContainText("1.67");
});

test("return navigation falls back to the validated URL without a usable history index", async ({
  page,
}) => {
  const source = `/${seeded.accountBookId}/settings/categories?tab=EQUITY-INCOME&showArchived=false`;
  await page.goto(`/${seeded.accountBookId}/${incomeId}`);
  await page.evaluate(
    (href) =>
      history.replaceState(
        { ...history.state, ledgerReturnTarget: { href, label: "Categories" } },
        "",
      ),
    source,
  );
  await page.reload();
  await page.getByRole("link", { name: "Back to Categories" }).click();
  await expect(page).toHaveURL(source);
});
