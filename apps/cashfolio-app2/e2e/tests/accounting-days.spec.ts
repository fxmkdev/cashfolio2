import {
  seedDatabase,
  seedExplicitGainLossDrilldownScenario,
} from "../support/db";
import { expect, test, useIsolatedE2EUser } from "../support/fixtures";
import { agGridCellByColId, agGridRowByText } from "../support/grid";

async function seedYearBoundary(userExternalId: string) {
  const { accountBookId, cashAccount } = await seedDatabase({ userExternalId });
  const accounts = { accountBookId, counterAccountId: cashAccount.id };
  // Give the January ledger a balance to carry forward.
  await seedExplicitGainLossDrilldownScenario({
    ...accounts,
    gainLossBookingDate: new Date("2025-12-31T00:00:00Z"),
  });
  const { transactionId } = await seedExplicitGainLossDrilldownScenario({
    ...accounts,
    gainLossBookingDate: new Date("2026-01-01T00:00:00Z"),
  });
  return { accountBookId, cashAccount, transactionId };
}

for (const timezoneId of ["America/Los_Angeles", "Europe/Zurich"]) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, locale: "en-US" });

    test("January 1 stays on the same accounting day after switching regional formats", async ({
      page,
      context,
    }, testInfo) => {
      const { accountBookId, cashAccount, transactionId } =
        await seedYearBoundary(await useIsolatedE2EUser(context, testInfo));

      async function checkAccountingDay(label: string) {
        const description = "E2E Explicit Gain/Loss Seed";
        await page.goto(`/${accountBookId}/${cashAccount.id}?period=2026-01`);
        const booking = agGridRowByText(page, description);
        await expect(agGridCellByColId(booking, "date")).toHaveText(label);
        const carry = agGridRowByText(page, "Balance carried forward");
        await expect(agGridCellByColId(carry, "date")).toHaveText("");

        await page.goto(
          `/${accountBookId}/dashboard/gains-losses/${cashAccount.id}?period=2026-01`,
        );
        const adjustment = page
          .getByRole("heading", { name: "Recorded Adjustments" })
          .locator("..")
          .getByRole("row")
          .filter({ hasText: description });
        await expect(agGridCellByColId(adjustment, "date")).toHaveText(label);
        await adjustment
          .getByRole("button", { name: "Open Transaction" })
          .click();

        await expect(page).toHaveURL(
          (url) =>
            url.pathname === `/${accountBookId}/transactions` &&
            url.searchParams.get("period") === "2026-01",
        );
        const selected = page
          .getByRole("grid", { name: "Transactions", exact: true })
          .locator(".ag-row.transaction-inspected");
        await expect(selected).toHaveAttribute("row-id", transactionId);
        await expect(agGridCellByColId(selected, "date")).toHaveText(label);
        const details = page.getByRole("region", {
          name: `Transaction Details: ${description}`,
        });
        await expect(
          details.getByRole("gridcell", { name: label, exact: true }),
        ).toHaveCount(2);
      }

      await checkAccountingDay("1/1/2026");
      await page.goto("/user-settings");
      await page.getByRole("combobox", { name: /Regional Format/ }).click();
      await page.getByRole("option", { name: "German (Switzerland)" }).click();
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("User settings saved.")).toBeVisible();
      await checkAccountingDay("1.1.2026");
    });
  });
}
