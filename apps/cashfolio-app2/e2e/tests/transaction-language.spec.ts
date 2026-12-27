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
