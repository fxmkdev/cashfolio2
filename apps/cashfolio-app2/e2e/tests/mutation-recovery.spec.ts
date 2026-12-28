import { getRowAction } from "../support/grid";
import { uploadStatementFile } from "../support/ui";
import { expandArchivedGroups } from "../support/grid";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { expect, test, type Page } from "../support/fixtures";
import {
  seedDatabase,
  type SeededData,
  countTransactionsByDescription,
} from "../support/db";
import { prisma } from "../support/db-client";
import {
  agGridRowByText,
  agGridCellByColId,
  clickRowAction,
  revealRowActions,
  setGridAccountTreeCellValue,
} from "../support/grid";
import {
  openCreateSimpleTransaction,
  selectAccountLeaf,
} from "../support/transaction-form";

let seeded: SeededData;

for (const nodeType of ["account", "accountGroup"] as const) {
  test(`direct ${nodeType} unarchive shows a stale-ancestor rejection and refreshes eligibility`, async ({
    page,
  }) => {
    const parentId = createId();
    const id = createId();
    const name = `Rejected unarchive ${nodeType}`;
    await prisma.accountGroup.create({
      data: {
        id: parentId,
        accountBookId: seeded.accountBookId,
        name: `Parent ${nodeType}`,
        type: "BALANCE",
      },
    });
    if (nodeType === "account") {
      await prisma.account.create({
        data: {
          id,
          accountBookId: seeded.accountBookId,
          name,
          type: "BALANCE",
          groupId: parentId,
          isActive: false,
          unit: "CURRENCY",
          currency: "CHF",
        },
      });
    } else {
      await prisma.accountGroup.create({
        data: {
          id,
          accountBookId: seeded.accountBookId,
          name,
          type: "BALANCE",
          parentGroupId: parentId,
          isActive: false,
        },
      });
    }
    await page.goto(
      `/${seeded.accountBookId}/accounts?tab=ASSET&mode=archived`,
    );
    const parentRow = agGridRowByText(page, `Parent ${nodeType}`);
    await expect(parentRow).toBeVisible();
    const contracted = parentRow.locator(".ag-group-contracted").first();
    if (await contracted.isVisible()) await contracted.click();
    await expect(
      page.locator(`[row-id="__archived__:group:${parentId}"]`),
    ).toBeVisible();
    await expandArchivedGroups(page);
    const row = agGridRowByText(page, name);
    await expect(row).toBeVisible();
    const actionRow = await revealRowActions(row);
    await expect(await getRowAction(actionRow, "Unarchive")).toBeEnabled();
    await prisma.accountGroup.update({
      where: {
        id_accountBookId: { id: parentId, accountBookId: seeded.accountBookId },
      },
      data: { isActive: false },
    });
    await clickRowAction(row, "Unarchive");
    await expect(page.getByRole("alert")).toContainText(
      "parent group is archived",
    );
    await expect(
      page.getByText(`Unarchive ${name}`, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "This item is no longer eligible to unarchive. Check the refreshed account list.",
        { exact: true },
      ),
    ).toBeVisible();
    // Refreshing moves the inactive parent into a newly collapsed Archived branch.
    await expandArchivedGroups(page);
    await expect(parentRow).toBeVisible();
    if (await contracted.isVisible()) await contracted.click();
    await expandArchivedGroups(page);
    const refreshedActionRow = await revealRowActions(row);
    await expect(
      await getRowAction(refreshedActionRow, "Unarchive"),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Refresh Choices" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "parent group is archived",
    );
    const where = {
      id_accountBookId: { id, accountBookId: seeded.accountBookId },
    };
    const saved =
      nodeType === "account"
        ? await prisma.account.findUniqueOrThrow({ where })
        : await prisma.accountGroup.findUniqueOrThrow({ where });
    expect(saved.isActive).toBe(false);
  });
}

test.beforeEach(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });
});
async function fillDraft(page: Page, description: string) {
  await page.goto(`/${seeded.accountBookId}/${seeded.cashAccount.id}`);
  const dialog = await openCreateSimpleTransaction(page);
  await dialog.getByLabel("Date").fill("01/04/2026");
  await dialog.getByLabel("Description").fill(description);
  await dialog.getByLabel("Amount").fill("20");
  await dialog.getByLabel("Account or Category").click();
  await selectAccountLeaf(page, seeded.expenseAccount.name);
  return dialog;
}

test("a changed start date rejects an open draft without losing its inputs", async ({
  page,
}) => {
  const description = "Rejected date draft";
  const dialog = await fillDraft(page, description);
  const date = await dialog.getByLabel("Date").inputValue();
  await prisma.accountBook.update({
    where: { id: seeded.accountBookId },
    data: { startDate: new Date("2026-02-01") },
  });
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Date cannot be before account book start date (2/1/2026).",
  );
  await expect(dialog.getByLabel("Description")).toHaveValue(description);
  await expect(dialog.getByLabel("Date")).toHaveValue(date);
  await expect(dialog.getByLabel("Amount")).toHaveValue("20");
  await expect(
    dialog.getByRole("button", { name: "Refresh Choices" }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "Refresh Choices" }).click();
  await expect(
    dialog.getByRole("button", { name: "Refresh Choices" }),
  ).toBeEnabled();
  await expect(dialog.getByLabel("Description")).toHaveValue(description);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description,
    }),
  ).toBe(0);
  await dialog.getByLabel("Date").fill("02/04/2026");
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description,
    }),
  ).toBe(1);
});

test("an archived counter account remains visible until the draft is corrected", async ({
  page,
}) => {
  const description = "Archived choice draft";
  const dialog = await fillDraft(page, description);
  const counterAccount = dialog.getByLabel("Account or Category");
  await expect(counterAccount).toHaveValue(seeded.expenseAccount.name);
  await prisma.account.update({
    where: {
      id_accountBookId: {
        id: seeded.expenseAccount.id,
        accountBookId: seeded.accountBookId,
      },
    },
    data: { isActive: false },
  });
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByLabel("Description")).toHaveValue(description);
  // The rejection alert can appear before the refreshed choices arrive.
  await expect(counterAccount).toHaveValue(
    `${seeded.expenseAccount.name} (no longer available)`,
  );
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    dialog.getByText(
      "The selected account or category is no longer available. Choose another account or category.",
    ),
  ).toBeVisible();
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description,
    }),
  ).toBe(0);
  await counterAccount.click();
  await selectAccountLeaf(page, seeded.savingsAccount.name);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description,
    }),
  ).toBe(1);
});

for (const action of ["Archive", "Delete"] as const) {
  test(`${action.toLowerCase()} rejection keeps the confirmation open with recovery feedback`, async ({
    page,
  }) => {
    const id = createId();
    const name = `Concurrent ${action}`;
    await prisma.account.create({
      data: {
        id,
        name,
        type: "BALANCE",
        unit: "CURRENCY",
        currency: "CHF",
        accountBookId: seeded.accountBookId,
      },
    });
    await page.goto(`/${seeded.accountBookId}/accounts?tab=ASSET`);
    await clickRowAction(agGridRowByText(page, name), action);
    const dialog = page.getByRole("dialog", {
      name: `${action} Account`,
      exact: true,
    });
    await expect(dialog).toBeVisible();
    const transactionId = createId();
    await prisma.transaction.create({
      data: {
        id: transactionId,
        accountBookId: seeded.accountBookId,
        description: "Concurrent booking",
        bookings: {
          create: [
            {
              id: createId(),
              accountId: id,
              date: new Date("2026-04-01"),
              description: "",
              value: "10",
              unit: "CURRENCY",
              currency: "CHF",
            },
            {
              id: createId(),
              accountId: seeded.cashAccount.id,
              date: new Date("2026-04-01"),
              description: "",
              value: "-10",
              unit: "CURRENCY",
              currency: "CHF",
            },
          ],
        },
      },
    });
    await dialog.getByRole("button", { name: action, exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      action === "Archive" ? /balance/i : /booking/i,
    );
    await expect(
      dialog.getByRole("button", { name: "Refresh Choices" }),
    ).toBeEnabled();
    const account = await prisma.account.findUniqueOrThrow({
      where: { id_accountBookId: { id, accountBookId: seeded.accountBookId } },
    });
    expect(account.isActive).toBe(true);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  });
}

test("a rejected import retains edited review rows and inclusion choices", async ({
  page,
}) => {
  await page.goto(
    `/${seeded.accountBookId}/${seeded.cashAccount.id}/import-statement`,
  );
  await expect(
    page.getByRole("heading", { name: "Import Statement", exact: true }),
  ).toBeVisible();
  await uploadStatementFile(page, {
    name: "draft.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "date,amount,original amount,original currency,exchange rate,description\n2026-04-01,-10,,,,Retained review\n2026-04-02,-20,,,,Excluded review",
    ),
  });
  const row = agGridRowByText(page, "Retained review");
  await expect(row).toBeVisible();
  await setGridAccountTreeCellValue({
    root: page,
    rowIndex: Number(await row.getAttribute("row-index")),
    colId: "counterAccountId",
    accountName: seeded.expenseAccount.name,
  });
  // Exclude the second row while retaining the first row's counter-account edit.
  await agGridRowByText(page, "Excluded review").getByRole("checkbox").click();
  await expect(
    page.getByRole("button", { name: "Import Transactions", exact: true }),
  ).toBeEnabled();
  await prisma.accountBook.update({
    where: { id: seeded.accountBookId },
    data: { startDate: new Date("2026-05-01") },
  });
  await page
    .getByRole("button", { name: "Import Transactions", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Date cannot be before account book start date",
  );
  await expect(page).toHaveURL(/import-statement/);
  await expect(agGridCellByColId(row, "counterAccountId")).toContainText(
    seeded.expenseAccount.name,
  );
  await expect(row.getByRole("checkbox")).toBeChecked();
  await expect(
    agGridRowByText(page, "Excluded review").getByRole("checkbox"),
  ).not.toBeChecked();
  await expect(agGridCellByColId(row, "status")).toContainText("Error");
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description: "Retained review",
    }),
  ).toBe(0);
  await expect(
    page.getByRole("button", { name: "Import Transactions", exact: true }),
  ).toBeDisabled();
});

for (const entity of ["account", "group"] as const) {
  test(`a refreshed ${entity} form retains its unsaved name`, async ({
    page,
  }) => {
    const id = createId();
    const original = `Original ${entity}`;
    const duplicate = `Unsaved ${entity}`;
    const data = {
      id,
      name: original,
      accountBookId: seeded.accountBookId,
      type: "BALANCE" as const,
    };
    if (entity === "account")
      await prisma.account.create({
        data: { ...data, unit: "CURRENCY", currency: "CHF" },
      });
    else await prisma.accountGroup.create({ data });
    await page.goto(`/${seeded.accountBookId}/accounts?tab=ASSET`);
    await clickRowAction(agGridRowByText(page, original), "Edit");
    const dialog = page.getByRole("dialog", {
      name: entity === "account" ? "Edit Account" : "Edit Group",
    });
    await dialog.getByLabel("Name").fill(duplicate);
    // Another writer creates the sibling after the form's validation snapshot.
    if (entity === "account")
      await prisma.account.create({
        data: {
          ...data,
          id: createId(),
          name: duplicate,
          unit: "CURRENCY",
          currency: "CHF",
        },
      });
    else
      await prisma.accountGroup.create({
        data: { ...data, id: createId(), name: duplicate },
      });
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("alert")).toContainText(/already exists/i);
    await expect(
      dialog.getByRole("button", { name: "Refresh Choices" }),
    ).toBeEnabled();
    await expect(dialog.getByLabel("Name")).toHaveValue(duplicate);
    await dialog.getByRole("button", { name: "Refresh Choices" }).click();
    await expect(dialog.getByLabel("Name")).toHaveValue(duplicate);
    const where = { id, name: original, accountBookId: seeded.accountBookId };
    const savedCount =
      entity === "account"
        ? await prisma.account.count({ where })
        : await prisma.accountGroup.count({ where });
    expect(savedCount).toBe(1);
  });
}

test("a rejected split draft retains both booking rows", async ({ page }) => {
  const description = "Retained split draft";
  const simple = await fillDraft(page, description);
  await simple.getByRole("button", { name: "Switch to Split Editor" }).click();
  const dialog = page
    .getByRole("dialog", { name: "Add Transaction" })
    .filter({ has: page.getByRole("button", { name: "Add Booking" }) });
  const bookingRows = dialog.locator(".ag-grid-scrolling-container > .ag-row");
  await expect(bookingRows).toHaveCount(2);
  const before = await bookingRows.allTextContents();
  await prisma.accountBook.update({
    where: { id: seeded.accountBookId },
    data: { startDate: new Date("2026-02-01") },
  });
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "Booking 1: Date cannot be before account book start date (2/1/2026). Booking 2: Date cannot be before account book start date (2/1/2026).",
  );
  await expect(
    dialog.getByRole("button", { name: "Refresh Choices" }),
  ).toBeEnabled();
  await expect(dialog.getByLabel("Description", { exact: true })).toHaveValue(
    description,
  );
  expect(await bookingRows.allTextContents()).toEqual(before);
  expect(
    await countTransactionsByDescription({
      accountBookId: seeded.accountBookId,
      description,
    }),
  ).toBe(0);
});
