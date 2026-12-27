import { selectReportGrouping } from "../support/report-page";
import { expect, test, useIsolatedE2EUser } from "../support/fixtures";

test("share a book with a verified Viewer and revoke access", async ({
  page,
  context,
  browser,
  baseURL,
}, testInfo) => {
  await useIsolatedE2EUser(context, testInfo);
  const other = await browser.newContext({ baseURL });
  try {
    const recipient = await useIsolatedE2EUser(other, testInfo);
    const email = recipient + "@example.test";
    await page.goto("/account-books/new");
    await page.getByLabel("Account Book Name").fill("Household");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/accounts\?/);
    const root = "/" + new URL(page.url()).pathname.split("/")[1];
    await expect(
      page.getByRole("button", { name: "Add Account", exact: true }),
    ).toBeVisible();
    await page.goto(root + "/settings/members");
    await expect(page).toHaveTitle("Members · Cashfolio");
    await page.getByLabel("Email Address").fill(email);
    await page.getByRole("button", { name: "Create Invitation Link" }).click();
    const link = await page.getByLabel("Invitation for " + email).inputValue();
    const viewer = await other.newPage();
    await viewer.goto(link);
    await expect(viewer).toHaveTitle("Account Book Invitation · Cashfolio");
    await viewer.getByRole("button", { name: "Accept Invitation" }).click();
    await expect(viewer).toHaveURL(/\/accounts\?/);
    await expect(viewer.getByText("Group By", { exact: true })).toBeVisible();
    await expect(
      viewer.getByRole("button", { name: "Add Account" }),
    ).toHaveCount(0);
    await expect(viewer.getByRole("button", { name: "Organize" })).toHaveCount(
      0,
    );
    await viewer.goto(root + "/transactions");
    await expect(
      viewer.getByRole("heading", { name: "Transactions", exact: true }),
    ).toBeVisible();
    await expect(
      viewer.getByRole("button", { name: "Add Transaction" }),
    ).toHaveCount(0);
    await viewer.goto(root + "/report");
    await selectReportGrouping(viewer, "Asset Class");
    await viewer.goto(root + "/settings/members");
    await expect(
      viewer.getByRole("button", { name: "Leave Account Book" }),
    ).toBeVisible();
    await expect(viewer.getByLabel("Email Address")).toHaveCount(0);
    await expect(viewer.getByLabel("More Account Book Actions")).toHaveCount(0);
    await page.reload();

    await page.getByRole("button", { name: "Revoke Access" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Revoke Access" })
      .click();
    await expect(
      page.getByRole("button", { name: "Revoke Access" }),
    ).toHaveCount(0);
    await viewer.reload();
    await expect(viewer.getByText("404", { exact: true })).toBeVisible();
  } finally {
    await other.close();
  }
});
