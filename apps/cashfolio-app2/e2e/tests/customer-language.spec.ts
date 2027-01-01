import { UserRole } from "../../src/.prisma-client/enums";
import { seedDatabase } from "../support/db";
import { prisma } from "../support/db-client";
import {
  expect,
  test,
  useIsolatedE2EUser,
  type Locator,
} from "../support/fixtures";

async function expectFullButtonLabel(button: Locator) {
  await expect(button).toBeVisible();
  const label = button.locator(".mantine-Button-label");
  await expect(label).toBeVisible();
  expect(
    await label.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
    ),
  ).toBe(true);
}

test.beforeEach(async ({ context }, testInfo) => {
  const externalId = await useIsolatedE2EUser(context, testInfo);
  await seedDatabase({
    userExternalId: externalId,
    userRoles: [UserRole.ADMIN],
  });
  await prisma.user.update({
    where: { externalId },
    data: { language: "de", locale: "en-CH" },
  });
});

test("a German invitation explains incomplete and rejected links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/invitation");
  await expect(page).toHaveTitle("Einladung zu einem Kontenbuch · Cashfolio");
  await expect(page.getByRole("alert")).toContainText(
    "vollständigen Einladungslink",
  );
  await page.goto("/");
  await page.goto("/invitation#" + "a".repeat(43));
  await page.getByRole("button", { name: "Einladung annehmen" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "bestätigten E-Mail-Adresse",
  );
  await expectFullButtonLabel(
    page.getByRole("button", {
      name: "Mit einer anderen E-Mail-Adresse anmelden",
    }),
  );
});

test("German self-deletion explains the impact without changing book names", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/user/delete");
  await expect(page).toHaveTitle("Ihr Cashfolio-Konto löschen · Cashfolio");
  await expect(
    page.getByText("Dieser Schritt lässt sich nicht rückgängig machen"),
  ).toBeVisible();
  await expect(
    page.getByText("E2E Account Book", { exact: true }),
  ).toBeVisible();
  await expectFullButtonLabel(
    page.getByRole("button", { name: "Mein Cashfolio-Konto löschen" }),
  );
  await page.goto("/user/delete?deleted=1");
  await expect(page).toHaveTitle("Cashfolio-Konto gelöscht · Cashfolio");
  await expect(
    page.getByRole("heading", { name: "Cashfolio-Konto gelöscht" }),
  ).toBeVisible();
});

test("German titles and shared controls return after visiting English Admin", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("link", { name: "Konten", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/.+ · Cashfolio$/);
  const dashboardTitle = await page.title();
  await page.getByRole("link", { name: "Administration" }).click();
  await expect(page).toHaveTitle("Admin · Cashfolio");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const menu = page.getByRole("button", { name: "E2E User" });
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Sign Out" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Back to App" }).click();
  await expect(page).toHaveTitle(dashboardTitle);
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await menu.click();
  await expect(page.getByRole("menuitem", { name: "Abmelden" })).toBeVisible();
});
