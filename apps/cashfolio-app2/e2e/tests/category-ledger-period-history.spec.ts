import { Temporal } from "../../src/shared/temporal";
import { seedDatabase, seedThreeBookingSplitTransaction } from "../support/db";
import { expect, test } from "../support/fixtures";

test("Back skips an automatically corrected category period but keeps explicit selections", async ({
  page,
  e2eExternalId,
}) => {
  const {
    accountBookId,
    cashAccount,
    savingsAccount,
    expenseAccount: source,
    unitlessExpenseAccount: destination,
  } = await seedDatabase({ userExternalId: e2eExternalId });
  const year = Temporal.Now.plainDateISO("UTC").year + 1;
  for (const [category, month] of [
    [source, "05"],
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

  const may = `/${accountBookId}/${source.id}?period=${year}-05`;
  const april = `/${accountBookId}/${destination.id}?period=${year}-04`;
  const period = page.getByTestId("period-picker-trigger");
  await page.goto(may);
  await page
    .getByRole("button", { name: `Switch Category: ${source.name}` })
    .click();
  await page
    .getByRole("option", { name: destination.name, exact: true })
    .click();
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
