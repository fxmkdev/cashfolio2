import { Unit } from "../../src/.prisma-client/enums";
import { seedDatabase, type SeededData } from "../support/db";
import { prisma } from "../support/db-client";
import { expect, test, type Locator, type Page } from "../support/fixtures";
import {
  agGridCellByColId,
  agGridRowByText,
  clickGridRowSelectionCheckbox,
  clickRowAction,
} from "../support/grid";
import {
  openEditTransaction,
  selectAccountLeaf,
} from "../support/transaction-form";

let seeded: SeededData;
test.beforeAll(async ({ e2eExternalId }) => {
  seeded = await seedDatabase({ userExternalId: e2eExternalId });
});

async function transfer(
  description: string,
  counterId = seeded.savingsAccount.id,
) {
  return prisma.transaction.create({
    data: {
      accountBookId: seeded.accountBookId,
      description,
      bookings: {
        create: [seeded.cashAccount.id, counterId].map(
          (accountId, sortOrder) => ({
            accountId,
            date: new Date("2026-05-10"),
            description: "",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: sortOrder === 0 ? "25" : "-25",
            sortOrder,
          }),
        ),
      },
    },
  });
}

function saved(id: string) {
  return prisma.transaction.findUniqueOrThrow({
    where: { id_accountBookId: { id, accountBookId: seeded.accountBookId } },
    include: {
      bookings: { orderBy: { sortOrder: "asc" } },
      accountBook: { select: { periodCacheRevision: true } },
    },
  });
}

function gotoPage(page: Page, scope: string) {
  return page.goto(`/${seeded.accountBookId}/${scope}?period=2026-05`);
}

async function edit(
  page: Page,
  description: string,
  scope = seeded.cashAccount.id,
) {
  await gotoPage(page, scope);
  if (scope === "transactions") {
    await agGridCellByColId(
      agGridRowByText(page, description),
      "description",
    ).click();
    await page
      .getByRole("region", { name: `Transaction Details: ${description}` })
      .getByRole("button", { name: "Edit", exact: true })
      .click();
  } else {
    await openEditTransaction(page, description);
  }
  return page.getByRole("dialog", { name: "Edit Transaction" });
}

async function changeAmount(page: Page, description: string) {
  const editor = await edit(page, description);
  await editor.getByLabel("Amount").fill("75");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();
}

async function expectRejected(editor: Locator, draft: string) {
  const save = editor.getByRole("button", { name: "Save" });
  await save.click();
  await expect(editor.getByRole("alert")).toContainText(
    "Copy your unsaved changes",
  );
  await expect(save).toBeEnabled();
  await expect(editor.getByLabel("Description")).toHaveValue(draft);
}

test("a stale save updates the sidebar when the current category has been archived", async ({
  page,
}) => {
  const { accountBookId } = seeded;
  const category = await prisma.account.create({
    data: {
      accountBookId,
      name: "Former income",
      type: "EQUITY",
      equityAccountSubtype: "INCOME",
    },
  });
  const original = await transfer("Concurrent category edit", category.id);
  const editor = await edit(page, original.description, category.id);
  const draft = "Keep the draft";
  await editor.getByLabel("Description").fill(draft);
  await prisma.transaction.update({
    where: { id_accountBookId: { id: original.id, accountBookId } },
    data: { description: "Updated in another tab" },
  });
  await prisma.account.update({
    where: { id_accountBookId: { id: category.id, accountBookId } },
    data: { isActive: false },
  });
  await expectRejected(editor, draft);
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("main").getByText("Archived", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Categories", exact: true }).click();
  await expect(page).toHaveURL(
    `/${accountBookId}/categories?tab=EQUITY-INCOME&showArchived=true`,
  );
  await expect(agGridRowByText(page, category.name)).toBeVisible();
});

test("a stale simple edit stays stale after refreshing choices and switching to split", async ({
  page,
  context,
}) => {
  const original = await transfer("Concurrent amount");
  const editor = await edit(page, original.description);
  const draft = "Keep this description";
  await editor.getByLabel("Description").fill(draft);
  await changeAmount(await context.newPage(), original.description);
  const newer = await saved(original.id);
  expect(newer.bookings.map((b) => b.value.toFixed())).toEqual(["75", "-75"]);
  await expectRejected(editor, draft);
  await expect(editor.getByLabel("Amount")).toHaveValue("25");
  await editor.getByRole("button", { name: "Refresh Choices" }).click();
  await editor.getByRole("button", { name: "Switch to Split Editor" }).click();
  await expect(
    editor.getByRole("button", { name: "Add Booking" }),
  ).toBeVisible();
  await expectRejected(editor, draft);
  expect(await saved(original.id)).toEqual(newer);
});

async function moveBookings(page: Page, descriptions: string[]) {
  await gotoPage(page, seeded.savingsAccount.id);
  const bulk = descriptions.length > 1;
  if (bulk) {
    for (const description of descriptions)
      await clickGridRowSelectionCheckbox(agGridRowByText(page, description));
    await page.getByRole("button", { name: "Rebook Selected" }).click();
  } else {
    await clickRowAction(agGridRowByText(page, descriptions[0]), "Rebook");
  }
  const dialog = page.getByRole("dialog", {
    name: bulk ? "Rebook Bookings" : "Rebook Booking",
  });
  await dialog.getByLabel("Account or Category").click();
  await selectAccountLeaf(page, seeded.investmentsAccount.name);
  await dialog.getByRole("button", { name: "Rebook", exact: true }).click();
  await expect(dialog).toBeHidden();
}

for (const mode of ["single", "bulk"]) {
  test(`Transactions preserves the draft after ${mode} rebooking in another tab`, async ({
    page,
    context,
  }) => {
    const original = await transfer(`Concurrent ${mode} transfer`);
    const descriptions = [original.description];
    if (mode === "bulk")
      descriptions.push((await transfer("Second transfer")).description);
    const editor = await edit(page, original.description, "transactions");
    const draft = "Pending description";
    await editor.getByLabel("Description").fill(draft);
    await moveBookings(await context.newPage(), descriptions);
    const newer = await saved(original.id);
    expect(newer.bookings[1].accountId).toBe(seeded.investmentsAccount.id);
    await expectRejected(editor, draft);
    expect(await saved(original.id)).toEqual(newer);
  });
}

test("a different transaction in the same book can still be saved", async ({
  page,
  context,
}) => {
  const original = await transfer("Independent transfer");
  const other = await transfer("Other transfer");
  const editor = await edit(page, original.description, "transactions");
  await editor.getByLabel("Description").fill("Independent change");
  await changeAmount(await context.newPage(), other.description);
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(editor).toBeHidden();
  expect((await saved(original.id)).description).toBe("Independent change");
});
