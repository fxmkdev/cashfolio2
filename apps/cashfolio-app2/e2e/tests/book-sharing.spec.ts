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
    await expect(page).toHaveTitle("Account Book Settings · Cashfolio");
    await expect(page).toHaveURL(root + "/settings#members");
    await page.getByRole("button", { name: "Invite a Viewer" }).click();
    await page.getByLabel("Email Address").fill(email);
    await page.getByRole("button", { name: "Create Invitation Link" }).click();
    const link = await page.getByLabel("Invitation for " + email).inputValue();
    // The Viewer joins after the Owner has already opened the delete dialog.
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close" })
      .click();
    await page.getByRole("button", { name: "Delete Account Book…" }).click();
    const deletion = page.getByRole("dialog", { name: "Delete Account Book" });
    await deletion.getByLabel("Account Book Name").fill("Household");
    await expect(deletion.getByText(/will remove access/)).toHaveCount(0);
    const viewer = await other.newPage();
    await viewer.goto(link);
    await expect(viewer).toHaveTitle("Account Book Invitation · Cashfolio");
    await viewer.getByRole("button", { name: "Accept Invitation" }).click();
    await expect(viewer).toHaveURL(root + "/dashboard");
    await viewer.getByRole("link", { name: "Accounts", exact: true }).click();
    await deletion.getByRole("button", { name: "Delete Account Book" }).click();
    await expect(deletion.getByRole("alert")).toContainText(
      "The number of Viewers has changed",
    );
    await expect(
      deletion.getByText(/remove access for 1 Viewer\./),
    ).toBeVisible();
    await deletion.getByRole("button", { name: "Cancel" }).click();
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
    await expect(
      viewer.getByRole("grid", { name: "Transactions", exact: true }),
    ).toHaveAccessibleDescription(
      "Press Enter on a transaction cell to view details.",
    );
    await viewer.goto(root + "/dashboard?period=last-month");
    await selectReportGrouping(viewer, "Asset Class");
    await viewer.goto(root + "/settings/members");
    await expect(
      viewer.getByRole("button", { name: "Leave Account Book" }),
    ).toBeVisible();
    await expect(viewer.getByLabel("Email Address")).toHaveCount(0);
    await expect(
      viewer.getByRole("button", { name: "Delete Account Book…" }),
    ).toHaveCount(0);
    // The conflict refresh should also update Members without a page reload.
    await expect(page.getByText(email, { exact: true })).toBeVisible();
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
