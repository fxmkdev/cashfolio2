import { openDialogFromButton } from "../support/ui";
import { prisma } from "../support/db-client";
import {
  expect,
  test,
  useIsolatedE2EUser,
  setE2EAuthCookie,
  type Page,
} from "../support/fixtures";

test.use({ locale: "fr-CH" });

async function expectServerNameError(page: Page) {
  // Simulate an older client with a higher limit. Keep the real server response
  // and exercise the same transport and form as a normal submission.
  const submittedName = "LongBookName";
  await page.getByLabel("Name des Kontenbuchs").fill(submittedName);
  await page.route(
    "**/_serverFn/**",
    async (route) => {
      const body = route.request().postData();
      if (!body?.includes(submittedName)) return route.fallback();
      await route.continue({
        postData: body.replace(submittedName, "x".repeat(256)),
      });
    },
    { times: 1 },
  );
  const rejected = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().includes("/_serverFn/"),
  );
  await page.getByRole("button", { name: "Erstellen", exact: true }).click();
  const payload = await (await rejected).text();
  expect(payload).toContain("accountBookNameTooLong");
  expect(payload).toContain("255");
  await expect(
    page.getByText("Der Name darf höchstens 255 Zeichen lang sein."),
  ).toBeVisible();
}

test("German onboarding persists the language and translates a server field error", async ({
  context,
  page,
}, testInfo) => {
  const externalId = await useIsolatedE2EUser(context, testInfo);
  await page.goto("/account-books/new");
  await page.getByLabel("Account Book Name").fill("Household");
  await page.getByRole("combobox", { name: "Language" }).click();
  await page.getByRole("option", { name: "Deutsch" }).click();
  await expect(page.getByLabel("Name des Kontenbuchs")).toHaveValue(
    "Household",
  );
  await expect(page).toHaveTitle("Kontenbuch erstellen · Cashfolio");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  const name = page.getByLabel("Name des Kontenbuchs");
  await expectServerNameError(page);
  const create = page.getByRole("button", { name: "Erstellen", exact: true });
  await name.fill("Household");
  await create.click();
  await expect(page).toHaveURL(/\/accounts\?/);
  const accountBookId = new URL(page.url()).pathname.split("/")[1]!;
  const defaults = () =>
    prisma.classificationNode.findMany({
      where: {
        accountBookId,
        schemeId: "assetClass",
        id: { in: ["EQUITIES", "FIXED_INCOME"] },
      },
      select: { name: true },
      orderBy: { sortOrder: "asc" },
    });
  const expected = [{ name: "Equities" }, { name: "Fixed Income" }];
  expect(await defaults()).toEqual(expected);
  await prisma.user.update({
    where: { externalId },
    data: { locale: "de-DE" },
  });
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Konten", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "E2E User" }).click();
  await page.getByRole("menuitem", { name: "Benutzereinstellungen" }).click();
  await expect(
    page.getByRole("combobox", { name: /Regionales Format/ }),
  ).toHaveValue("Deutsch (Deutschland)");
  await page.getByRole("combobox", { name: "Sprache" }).click();
  await page.getByRole("option", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("User settings saved.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(
    await prisma.user.findUniqueOrThrow({
      where: { externalId },
      select: { language: true, locale: true },
    }),
  ).toEqual({ language: "en", locale: "de-DE" });
  expect(await defaults()).toEqual(expected);
  await page.getByRole("link", { name: "Back to Household" }).click();
  const dialog = await openDialogFromButton(page, {
    buttonName: "Add Account",
    dialogName: "New Account",
  });
  const balance = dialog.getByLabel("Opening Balance");
  await balance.fill("1234,56");
  await balance.blur();
  await expect(balance).toHaveValue("1.234,56");
});

test("a language-only save keeps the regional format automatic across browsers", async ({
  context,
  page,
  browser,
}, testInfo) => {
  const externalId = await useIsolatedE2EUser(context, testInfo);
  await prisma.user.create({
    data: { externalId, language: "de", locale: null },
  });
  await page.goto("/user-settings");
  await expect(
    page.getByRole("combobox", { name: /Regionales Format/ }),
  ).toHaveValue("Französisch (Schweiz)");
  await page.getByRole("combobox", { name: "Sprache" }).click();
  await page.getByRole("option", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveTitle("User Settings · Cashfolio");
  expect(
    await prisma.user.findUniqueOrThrow({
      where: { externalId },
      select: { language: true, locale: true },
    }),
  ).toEqual({ language: "en", locale: null });
  const other = await browser.newContext({
    locale: "de-AT",
    baseURL: testInfo.project.use.baseURL,
  });
  try {
    await setE2EAuthCookie(other, externalId, testInfo);
    const settings = await other.newPage();
    await settings.goto("/user-settings");
    await expect(
      settings.getByRole("combobox", { name: "Language" }),
    ).toHaveValue("English");
    await expect(
      settings.getByRole("combobox", { name: /Regional Format/ }),
    ).toHaveValue("German (Austria)");
    await expect(
      settings.getByText(/Example: .*1[.\s]234[.\s]567,89/),
    ).toBeVisible();
  } finally {
    await other.close();
  }
});
