import { expect, test, useIsolatedE2EUser } from "../support/fixtures";
import {
  getTransactionBookingsByDescription,
  seedDatabase,
} from "../support/db";
import { prisma } from "../support/db-client";
import {
  agGridRowByText,
  revealRowActions,
  selectAccountTreeLeaf,
} from "../support/grid";
import { openDialogFromButton } from "../support/ui";

const buenosAiresTest = test.extend({
  timezoneId: "America/Argentina/Buenos_Aires",
});

buenosAiresTest(
  "Spanish ledger preserves an Argentine amount and day after switching to English",
  async ({ page, context }, testInfo) => {
    const externalId = await useIsolatedE2EUser(context, testInfo);
    const { accountBookId, cashAccount, savingsAccount } = await seedDatabase({
      userExternalId: externalId,
    });
    await prisma.user.update({
      where: { externalId },
      data: { language: "es", locale: "es-AR" },
    });
    const ledger = `/${accountBookId}/${cashAccount.id}`;
    await page.goto(ledger);
    const title = "Agregar transacción";
    const dialog = await openDialogFromButton(page, {
      buttonName: title,
      dialogName: title,
    });
    const description = "Rent 10.55";
    await dialog.getByLabel("Fecha").fill("04/03/2026");
    await dialog.getByLabel("Descripción").fill(description);
    await dialog.getByLabel("Importe").fill("10,55");
    const create = dialog.getByRole("button", { name: "Crear", exact: true });
    await create.click();
    await expect(
      dialog.getByText("La cuenta o categoría es obligatoria"),
    ).toBeVisible();
    await expect(dialog.getByLabel("Importe")).toHaveValue("10,55");
    await expect(dialog.getByLabel("Fecha")).toHaveValue("04/03/2026");
    await dialog.getByLabel("Cuenta o categoría").click();
    await selectAccountTreeLeaf(page, savingsAccount.name);
    await create.click();
    await expect(dialog).toBeHidden();
    await expect(agGridRowByText(page, description)).toBeVisible();
    const bookings = await getTransactionBookingsByDescription({
      accountBookId,
      description,
    });
    expect(bookings.map((b) => b.value)).toEqual([10.55, -10.55]);
    expect(bookings.map((b) => b.date)).toEqual([
      "2026-03-04T00:00:00.000Z",
      "2026-03-04T00:00:00.000Z",
    ]);

    await page.goto("/user-settings");
    await page.getByRole("combobox", { name: "Idioma" }).click();
    await page.getByRole("option", { name: "English", exact: true }).click();
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.goto(ledger);
    const row = await revealRowActions(agGridRowByText(page, description));
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit Transaction" });
    await expect(edit.getByLabel("Description")).toHaveValue(description);
    await expect(edit.getByLabel("Amount")).toHaveValue("10,55");
    await expect(edit.getByLabel("Date")).toHaveValue("04/03/2026");
  },
);

test("German ledger preserves a Swiss English decimal through validation, saving and reopening", async ({
  page,
  context,
}, testInfo) => {
  const externalId = await useIsolatedE2EUser(context, testInfo);
  const { accountBookId, cashAccount, savingsAccount } = await seedDatabase({
    userExternalId: externalId,
  });
  await prisma.user.update({
    where: { externalId },
    data: { language: "de", locale: "en-CH" },
  });
  await page.goto(`/${accountBookId}/${cashAccount.id}`);
  const title = "Transaktion hinzufügen";
  const dialog = await openDialogFromButton(page, {
    buttonName: title,
    dialogName: title,
  });
  const description = "Rent 10.55";
  await dialog.getByLabel("Beschreibung").fill(description);
  await dialog.getByLabel("Betrag").fill("10.55");
  const create = dialog.getByRole("button", { name: "Erstellen", exact: true });
  await create.click();
  await expect(
    dialog.getByText("Konto oder Kategorie ist erforderlich"),
  ).toBeVisible();
  await expect(dialog.getByLabel("Betrag")).toHaveValue("10.55");
  await dialog.getByLabel("Konto oder Kategorie").click();
  await selectAccountTreeLeaf(page, savingsAccount.name);
  await create.click();
  await expect(dialog).toBeHidden();
  const row = agGridRowByText(page, description);
  await expect(row).toBeVisible();
  const bookings = await getTransactionBookingsByDescription({
    accountBookId,
    description,
  });
  expect(bookings.map((b) => b.value)).toEqual([10.55, -10.55]);
  await page.reload();
  await expect(row).toBeVisible();
  const visibleRow = await revealRowActions(row);
  await visibleRow
    .getByRole("button", { name: "Bearbeiten", exact: true })
    .click();
  const edit = page.getByRole("dialog", { name: "Transaktion bearbeiten" });
  await expect(edit.getByLabel("Beschreibung")).toHaveValue(description);
  await expect(edit.getByLabel("Betrag")).toHaveValue("10.55");
});
