import { Temporal } from "../../src/shared/temporal";
import { seedDatabase, seedThreeBookingSplitTransaction } from "../support/db";
import { expect, test, type Page } from "../support/fixtures";

async function seedScheduledCategories(e2eExternalId: string) {
  const {
    accountBookId,
    cashAccount,
    savingsAccount,
    expenseAccount: source,
    unitlessExpenseAccount: destination,
  } = await seedDatabase({ userExternalId: e2eExternalId });
  const year = Temporal.Now.plainDateISO("UTC").year + 1;
  for (const [category, month] of [
    [source, "06"],
    [destination, "04"],
  ] as const) {
    await seedThreeBookingSplitTransaction({
      accountBookId,
      currentAccountId: cashAccount.id,
      debitAccountIds: [category.id, savingsAccount.id],
      date: `${year}-${month}-15T00:00:00Z`,
      description: `Scheduled ${category.name}`,
    });
  }

  return { accountBookId, year, source, destination };
}

async function switchCategory(page: Page, source: string, destination: string) {
  await page
    .getByRole("button", { name: `Switch Category: ${source}` })
    .click();
  await page.getByRole("option", { name: destination, exact: true }).click();
}

test("Back skips an automatically corrected category period but keeps explicit selections", async ({
  page,
  e2eExternalId,
}) => {
  const { accountBookId, year, source, destination } =
    await seedScheduledCategories(e2eExternalId);
  const may = `/${accountBookId}/${source.id}?period=${year}-05`;
  const april = `/${accountBookId}/${destination.id}?period=${year}-04`;
  const period = page.getByTestId("period-picker-trigger");
  await page.goto(may);
  await switchCategory(page, source.name, destination.name);
  await expect(page).toHaveURL(april);
  await expect(period).toHaveText(`April ${year}`);
  await page.goBack();
  await expect(page).toHaveURL(may);
  await expect(period).toHaveText(`May ${year}`);
  await page.goForward();
  await expect(page).toHaveURL(april);
  await expect(period).toHaveText(`April ${year}`);

  await page.getByRole("button", { name: "Previous Period" }).click();
  await expect(page).toHaveURL(
    `/${accountBookId}/${destination.id}?period=${year}-03`,
  );
  await expect(period).toHaveText(`March ${year}`);
  await page.goBack();
  await expect(page).toHaveURL(april);
  await expect(period).toHaveText(`April ${year}`);
});

test("Back and Forward preserve a two-month span across different category bounds", async ({
  page,
  e2eExternalId,
}) => {
  const { accountBookId, year, source, destination } =
    await seedScheduledCategories(e2eExternalId);
  const mayJune = `/${accountBookId}/${source.id}?period=months_${year}-05-01_${year}-06-30`;
  const marchApril = `/${accountBookId}/${destination.id}?period=months_${year}-03-01_${year}-04-30`;
  const period = page.getByTestId("period-picker-trigger");
  await page.goto(mayJune);
  await switchCategory(page, source.name, destination.name);
  await expect(page).toHaveURL(marchApril);
  await expect(period).toContainText(/Mar.*Apr/);
  await expect(
    page.getByRole("button", { name: "Previous Period" }),
  ).toBeEnabled();
  await page.goBack();
  await expect(page).toHaveURL(mayJune);
  await expect(period).toContainText(/May.*Jun/);
  await page.goForward();
  await expect(page).toHaveURL(marchApril);
  await expect(period).toContainText(/Mar.*Apr/);
});
