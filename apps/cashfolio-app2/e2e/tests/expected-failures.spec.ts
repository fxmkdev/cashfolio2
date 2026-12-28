import { Buffer } from "node:buffer";
import {
  expect,
  test,
  useIsolatedE2EUser,
  type Page,
} from "../support/fixtures";
import { seedDatabase, countTransactionsByDescription } from "../support/db";
import { prisma } from "../support/db-client";
import {
  selectAccountTreeLeaf,
  agGridRowByText,
  setGridAccountTreeCellValue,
} from "../support/grid";
import { openDialogFromButton, uploadStatementFile } from "../support/ui";

function rejection(page: Page, description: string) {
  return page.waitForResponse(
    (response) =>
      response.url().includes("/_serverFn/") &&
      response.request().method() === "POST" &&
      !!response.request().postData()?.includes(description),
  );
}

async function changeStart(accountBookId: string) {
  await prisma.accountBook.update({
    where: { id: accountBookId },
    data: { startDate: new Date("2026-02-01") },
  });
}

async function expectEarlyDate(
  response: ReturnType<typeof rejection>,
  code: string,
  accountBookId: string,
  description: string,
) {
  const payload = await (await response).text();
  expect(payload).toContain(code);
  expect(payload).toContain("earlyDate");
  expect(payload).toContain("2026-02-01");
  expect(payload).not.toMatch(
    /Date cannot be before|Das Datum darf nicht|PrismaClient|\.server\.ts/,
  );
  expect(payload).not.toContain(description);
  expect(
    await countTransactionsByDescription({ accountBookId, description }),
  ).toBe(0);
}

const importDescription = "Private statement draft";
async function prepareImport(
  page: Page,
  seeded: Awaited<ReturnType<typeof seedDatabase>>,
  german = false,
  period?: string,
) {
  await page.goto(
    `/${seeded.accountBookId}/${seeded.cashAccount.id}/import-statement${period ? `?period=${period}` : ""}`,
  );
  await uploadStatementFile(page, {
    name: "draft.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "date,amount,original amount,original currency,exchange rate,description\n2026-01-04,-10,,,," +
        importDescription,
    ),
  });
  const row = agGridRowByText(page, importDescription);
  await expect(row).toBeVisible();
  await setGridAccountTreeCellValue({
    root: page,
    rowIndex: Number(await row.getAttribute("row-index")),
    colId: "counterAccountId",
    accountName: seeded.expenseAccount.name,
  });
  const button = page.getByRole("button", {
    name: german ? "Transaktionen importieren" : "Import Transactions",
    exact: true,
  });
  await expect(button).toBeEnabled();
  return button;
}

for (const language of ["en", "de"] as const) {
  const german = language === "de";
  const earlyDate = german
    ? "Das Datum darf nicht vor dem Startdatum des Kontenbuchs (2/1/2026) liegen."
    : "Date cannot be before account book start date (2/1/2026).";

  test(`simple editor translates a server rejection in ${language}`, async ({
    page,
    context,
  }, testInfo) => {
    const externalId = await useIsolatedE2EUser(context, testInfo);
    const { accountBookId, cashAccount, savingsAccount } = await seedDatabase({
      userExternalId: externalId,
    });
    await prisma.user.update({
      where: { externalId },
      data: { language, locale: "en-US" },
    });
    await page.goto(`/${accountBookId}/${cashAccount.id}`);
    const title = german ? "Transaktion hinzufügen" : "Add Transaction";
    const dialog = await openDialogFromButton(page, {
      buttonName: title,
      dialogName: title,
    });
    const description = "Private editor draft";
    const field = dialog.getByLabel(german ? "Beschreibung" : "Description");
    await dialog.getByLabel(german ? "Datum" : "Date").fill("01/04/2026");
    await field.fill(description);
    await dialog.getByLabel(german ? "Betrag" : "Amount").fill("20");
    await dialog
      .getByLabel(german ? "Konto oder Kategorie" : "Account or Category")
      .click();
    await selectAccountTreeLeaf(page, savingsAccount.name);
    await changeStart(accountBookId);
    const response = rejection(page, description);
    await dialog
      .getByRole("button", {
        name: german ? "Erstellen" : "Create",
        exact: true,
      })
      .click();
    await expectEarlyDate(
      response,
      "transactionValidation",
      accountBookId,
      description,
    );
    await expect(dialog.getByRole("alert")).toHaveText(earlyDate);
    await expect(field).toHaveValue(description);
  });

  test(`statement review translates a server rejection in ${language}`, async ({
    page,
    context,
  }, testInfo) => {
    const externalId = await useIsolatedE2EUser(context, testInfo);
    const seeded = await seedDatabase({ userExternalId: externalId });
    await prisma.user.update({
      where: { externalId },
      data: { language, locale: "en-US" },
    });
    const button = await prepareImport(page, seeded, german);
    await changeStart(seeded.accountBookId);
    const response = rejection(page, importDescription);
    await button.click();
    await expectEarlyDate(
      response,
      "statementRejected",
      seeded.accountBookId,
      importDescription,
    );
    await expect(page.getByRole("alert")).toContainText(earlyDate);
    await expect(agGridRowByText(page, importDescription)).toBeVisible();
    await expect(button).toBeDisabled();
  });
}

for (const loss of ["connection", "gateway", "json"] as const)
  test(`an unconfirmed import (${loss}) never repeats the write`, async ({
    page,
    e2eExternalId,
  }) => {
    const seeded = await seedDatabase({ userExternalId: e2eExternalId });
    const button = await prepareImport(page, seeded);
    let writes = 0;
    await page.route("**/_serverFn/**", async (route) => {
      if (!route.request().postData()?.includes(importDescription))
        return route.continue();
      writes++;
      if (loss === "json")
        return route.fulfill({ status: 502, json: { message: "Bad gateway" } });
      if (writes === 1) await route.fetch();
      if (loss === "gateway")
        return route.fulfill({
          status: 504,
          contentType: "text/plain",
          body: "Gateway Timeout",
        });
      await route.abort("failed");
    });
    await button.click();
    await expect(page.getByRole("alert")).toContainText("could not confirm");
    await expect(
      page.getByText(
        /Gateway Timeout|private diagnostics|Bad gateway|Statement imported/,
      ),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try Again" })).toHaveCount(
      0,
    );
    const refresh = page.getByRole("button", { name: "Refresh Choices" });
    await refresh.click();
    await expect(refresh).toBeEnabled();
    await expect(button).toBeDisabled();
    expect(writes).toBe(1);
    expect(
      await countTransactionsByDescription({
        accountBookId: seeded.accountBookId,
        description: importDescription,
      }),
    ).toBe(loss === "json" ? 0 : 1);
  });

test("confirmed import retries failed ledger reads without another POST", async ({
  page,
  e2eExternalId,
}) => {
  const seeded = await seedDatabase({ userExternalId: e2eExternalId });
  const button = await prepareImport(page, seeded);
  let writes = 0;
  let failures = 0;
  let offline = true;
  await page.route("**/_serverFn/**", async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.postData()?.includes(importDescription)
    )
      writes++;
    if (
      offline &&
      writes &&
      request.method() === "GET" &&
      request.url().includes(seeded.cashAccount.id)
    ) {
      failures++;
      return route.fulfill({
        status: 503,
        contentType: "text/plain",
        body: "private ledger diagnostics",
      });
    }
    return route.continue();
  });
  await button.click();
  const retry = page.getByRole("button", { name: "Refresh Ledger" });
  await expect(retry).toBeEnabled();
  await expect(page.getByRole("alert")).toContainText(
    "The transactions were imported",
  );
  await expect(page.getByText("private ledger diagnostics")).toHaveCount(0);
  await expect(button).toHaveCount(0);
  await retry.click();
  await expect.poll(() => failures).toBe(2);
  await expect(retry).toBeEnabled();
  offline = false;
  await retry.click();
  await expect(page).not.toHaveURL(/import-statement/);
  await expect(agGridRowByText(page, importDescription)).toBeVisible();
  expect(writes).toBe(1);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description: importDescription,
    }),
  ).toBe(1);
});

test("a failed January destination loader retains read-only recovery after a February import", async ({
  page,
  e2eExternalId,
}) => {
  const seeded = await seedDatabase({ userExternalId: e2eExternalId });
  const button = await prepareImport(page, seeded, false, "2026-02");
  let writes = 0;
  let januaryReads = 0;
  let failDestination = true;
  await page.route("**/_serverFn/**", async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.postData()?.includes(importDescription)
    )
      writes++;
    if (
      writes &&
      request.method() === "GET" &&
      request.url().includes(seeded.cashAccount.id) &&
      request.url().includes("2026-01")
    ) {
      januaryReads++;
      if (failDestination && januaryReads > 1)
        return route.fulfill({
          status: 503,
          contentType: "text/plain",
          body: "private ledger diagnostics",
        });
    }
    return route.continue();
  });
  await button.click();
  await expect(page).toHaveURL(/period=2026-01/);
  const retry = page.getByRole("button", { name: "Refresh Ledger" });
  await expect(retry).toBeEnabled();
  await expect(page.getByRole("alert")).toContainText(
    "The transactions were imported",
  );
  await expect(page.getByText("private ledger diagnostics")).toHaveCount(0);
  await expect(button).toHaveCount(0);
  expect(januaryReads).toBeGreaterThanOrEqual(2);
  failDestination = false;
  await retry.click();
  await expect(agGridRowByText(page, importDescription)).toBeVisible();
  expect(writes).toBe(1);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description: importDescription,
    }),
  ).toBe(1);
});
