import {
  seedDatabase,
  seedSecurityGainLossDrilldownScenario,
} from "../support/db";
import { prisma } from "../support/db-client";
import {
  test,
  expect,
  useIsolatedE2EUser,
  type Page,
} from "../support/fixtures";

test("two viewers share report values and a History selection through rename and restore", async ({
  page,
  context,
  browser,
  baseURL,
}, testInfo) => {
  const owner = await useIsolatedE2EUser(context, testInfo);
  const { accountBookId, securityAccount, cashAccount } = await seedDatabase({
    userExternalId: owner,
  });
  await seedSecurityGainLossDrilldownScenario({
    accountBookId,
    securityAccountId: securityAccount.id,
    counterAccountId: cashAccount.id,
  });
  const other = await browser.newContext({ baseURL, locale: "en-CH" });
  try {
    const viewer = await useIsolatedE2EUser(other, testInfo);
    await prisma.user.create({
      data: {
        externalId: viewer,
        language: "en",
        locale: "en-CH",
        accountBookLinks: { create: { accountBookId, role: "VIEWER" } },
      },
    });
    await prisma.user.update({
      where: { externalId: owner },
      data: { language: "de", locale: "en-CH" },
    });
    const english = await other.newPage();
    const report = "/" + accountBookId + "/report?period=2026-04";
    const history =
      "/" +
      accountBookId +
      "/history?mode=year&metric=gainsLosses&gainLossScope=asset-class:EQUITIES";
    const amount = async (p: Page, title: string) => {
      await p.goto(report);
      const card = p.getByTestId("period-stat-card-netWorth");
      await expect(card.getByText(title, { exact: true })).toBeVisible();
      return card.getByTestId("stat-value").innerText();
    };
    const expected = await amount(english, "Net Worth");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await amount(page, "Nettovermögen")).toBe(expected);
    async function checkLink(p: Page, view: string, name: string) {
      await p.goto(history);
      await expect(
        p.getByRole("textbox", { name: view, exact: true }),
      ).toHaveValue(name);
      expect(new URL(p.url()).searchParams.get("gainLossScope")).toBe(
        "asset-class:EQUITIES",
      );
    }
    async function editClass(name: string, restore: boolean) {
      await page.goto("/" + accountBookId + "/settings/classifications");
      await page
        .getByRole("button", { name: name + " – Bearbeiten", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Anlageklasse bearbeiten",
      });
      await dialog
        .getByRole("radio", {
          name: restore ? "Standardnamen wiederherstellen" : "Eigener Name",
        })
        .check();
      if (!restore)
        await dialog.getByRole("textbox", { name: /^Name/ }).fill("My Shares");
      await dialog.getByRole("button", { name: "Speichern" }).click();
      await expect(dialog).toBeHidden();
    }
    await checkLink(english, "View", "Equities");
    await checkLink(page, "Ansicht", "Aktien");
    await page.setViewportSize({ width: 1280, height: 900 });
    await editClass("Aktien", false);
    await checkLink(page, "Ansicht", "My Shares");
    await checkLink(english, "View", "My Shares");
    await editClass("My Shares", true);
    await checkLink(english, "View", "Equities");
    await checkLink(page, "Ansicht", "Aktien");
  } finally {
    await other.close();
  }
});
