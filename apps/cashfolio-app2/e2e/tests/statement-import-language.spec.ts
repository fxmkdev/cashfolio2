import { Buffer } from "node:buffer";
import { countTransactionsByDescription, seedDatabase } from "../support/db";
import { prisma } from "../support/db-client";
import {
  expect,
  test,
  useIsolatedE2EUser,
  type Page,
} from "../support/fixtures";
import { agGridRowByText, clickPinnedRowAction } from "../support/grid";
import { setGridAccountCellValue } from "../support/transaction-form";
import { uploadStatementFile } from "../support/ui";

const description = "Lunch & Öl – Zürich";

function upload(page: Page, amount: string) {
  return uploadStatementFile(page, {
    name: "statement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Booked;Cashflow;Original;Currency;Rate;Text\n2026-05-14;${amount};;;;${description}`,
    ),
  });
}

async function expectRejectedRow(page: Page, de: boolean) {
  await upload(page, "invalid");
  await expect(
    page.getByText(
      de
        ? "Zeile 2 (Betrag) erfordert eine Zahl mit einem Punkt als Dezimaltrennzeichen."
        : "Row 2: amount must be a dot-decimal number.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: de ? "Transaktionen importieren" : "Import Transactions",
    }),
  ).toHaveCount(0);
}

async function saveDraft(page: Page, de: boolean, accountName: string) {
  const row = agGridRowByText(page, description);
  await expect(row).toBeVisible();
  const actionLabel = de
    ? "Importierte Transaktion bearbeiten"
    : "Edit Imported Transaction";
  await clickPinnedRowAction({ row, actionLabel });
  const dialog = page.getByRole("dialog", { name: actionLabel });
  await expect(
    dialog.getByLabel(de ? "Beschreibung" : "Description", { exact: true }),
  ).toHaveValue(description);
  await setGridAccountCellValue({
    dialog,
    rowIndex: 1,
    accountName,
  });
  await dialog
    .getByRole("button", { name: de ? "Entwurf speichern" : "Save Draft" })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText(de ? "1 von 1 bereit" : "1 of 1 ready"),
  ).toBeVisible();
}

for (const language of ["en", "de"] as const) {
  test(`corrects a CSV row, edits the draft and imports it in ${language}`, async ({
    page,
    context,
  }, testInfo) => {
    const externalId = await useIsolatedE2EUser(context, testInfo);
    const { accountBookId, cashAccount, expenseAccount } = await seedDatabase({
      userExternalId: externalId,
    });
    await prisma.user.update({
      where: { externalId },
      data: { language, locale: "en-CH" },
    });
    const savedFormat = () =>
      prisma.account.findUniqueOrThrow({
        where: { id_accountBookId: { id: cashAccount.id, accountBookId } },
        select: { statementImportCsvFormat: true },
      });
    const before = await savedFormat();
    const de = language === "de";
    const count = () =>
      countTransactionsByDescription({ accountBookId, description });
    await page.goto(`/${accountBookId}/${cashAccount.id}?period=2026-05`);
    await page
      .getByRole("button", {
        name: de ? "Kontoauszug importieren" : "Import Statement",
      })
      .click();
    await expectRejectedRow(page, de);
    expect(await count()).toBe(0);
    const amount = "42.550000000000000000000000000001";
    await upload(page, `-${amount}`);
    await saveDraft(page, de, expenseAccount.name);
    expect(await count()).toBe(0);
    await page
      .getByRole("button", {
        name: de ? "Transaktionen importieren" : "Import Transactions",
      })
      .click();
    await expect(page).toHaveURL(
      (url) => url.pathname === `/${accountBookId}/${cashAccount.id}`,
    );
    expect(await savedFormat()).toEqual(before);
    const stored = await prisma.transaction.findFirstOrThrow({
      where: { accountBookId, description },
      include: { bookings: true },
    });
    const bookings = stored.bookings.map(({ accountId, value }) => ({
      accountId,
      value: value.toFixed(),
    }));
    expect(bookings).toHaveLength(2);
    expect(bookings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountId: cashAccount.id,
          value: `-${amount}`,
        }),
        expect.objectContaining({
          accountId: expenseAccount.id,
          value: amount,
        }),
      ]),
    );
  });
}
