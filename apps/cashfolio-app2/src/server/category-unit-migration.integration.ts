import { afterAll, beforeAll, expect, it } from "vitest";
import {
  bookId,
  db,
  disposeMutationDatabase,
  mutations,
  provisionMutationDatabase,
} from "./account-book-mutation.test-support";

const income = {
  accountBookId: bookId,
  type: "EQUITY",
  equityAccountSubtype: "INCOME",
} as const;
const salary = { ...income, id: "salary", name: "Salary", groupId: "job" };
const unitless = {
  unit: null,
  currency: null,
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
};

function readBookings() {
  // Compare the exact stored amounts, without converting decimals to numbers.
  return db.$queryRaw<Record<string, unknown>[]>`
    SELECT id, "accountId", "transactionId", "date", "description", "sortOrder",
           "unit"::text, currency, cryptocurrency, symbol, "tradeCurrency", "value"::text
    FROM "Booking" WHERE "accountBookId" = ${bookId} ORDER BY "sortOrder"
  `;
}
let originalBookings: Awaited<ReturnType<typeof readBookings>>;

async function seedLegacyCategories() {
  // Use the columns available before this migration, even as Prisma evolves.
  await db.$transaction([
    db.$executeRaw`INSERT INTO "User" (id, "externalId", "updatedAt")
      VALUES ('owner', 'fixture-owner', now())`,
    db.$executeRaw`INSERT INTO "AccountBook" (id, name, "referenceCurrency", "startDate", "updatedAt")
      VALUES (${bookId}, 'Book', 'CHF', '2026-01-01', now())`,
    db.$executeRaw`INSERT INTO "UserAccountBookLink" ("userId", "accountBookId")
      VALUES ('owner', ${bookId})`,
  ]);
  await db.$executeRaw`INSERT INTO "AccountGroup"
    (id, "accountBookId", name, type, "equityAccountSubtype", "parentGroupId", "updatedAt") VALUES
    ('work', ${bookId}, 'Work', 'EQUITY', 'INCOME', NULL, now()),
    ('job', ${bookId}, 'Job', 'EQUITY', 'INCOME', 'work', now())`;
  await db.$executeRaw`INSERT INTO "Account"
    (id, "accountBookId", name, type, "equityAccountSubtype", "groupId", unit, currency, "updatedAt") VALUES
    ('salary', ${bookId}, 'Salary', 'EQUITY', 'INCOME', 'job', 'CURRENCY', NULL, now()),
    ('bank', ${bookId}, 'Bank', 'BALANCE', NULL, NULL, 'CURRENCY', 'CHF', now())`;
  await db.$executeRaw`INSERT INTO "Account"
    (id, "accountBookId", name, "nameTranslations", type, "equityAccountSubtype", "isActive",
     currency, cryptocurrency, symbol, "tradeCurrency", "updatedAt") VALUES
    ('rent', ${bookId}, 'Rent', '{"de":"Miete"}', 'EQUITY', 'EXPENSE', false,
     'EUR', 'BTC', 'ABC', 'USD', now())`;
  await db.$executeRaw`INSERT INTO "Transaction" (id, "accountBookId", description, "updatedAt")
    VALUES ('pay', ${bookId}, 'Pay', now())`;
  await db.$executeRaw`INSERT INTO "Booking"
    (id, "accountBookId", "transactionId", "accountId", date, description, unit, currency, value, "sortOrder") VALUES
    ('debit', ${bookId}, 'pay', 'bank', '2026-02-01', '', 'CURRENCY', 'CHF', 123.123456789123456789, 0),
    ('credit', ${bookId}, 'pay', 'salary', '2026-02-01', '', 'CURRENCY', 'CHF', -123.123456789123456789, 1)`;
  originalBookings = await readBookings();
}

beforeAll(async () => {
  await provisionMutationDatabase({
    beforeMigration: "20261228170000_enforce_unitless_categories",
    seed: seedLegacyCategories,
  });
});
afterAll(disposeMutationDatabase);

it("repairs nested and archived categories and allows saving a translation without changing bookings", async () => {
  const accounts = await db.account.findMany({
    where: { accountBookId: bookId },
  });
  expect(accounts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ...salary, ...unitless }),
      expect.objectContaining({
        id: "rent",
        isActive: false,
        nameTranslations: { de: "Miete" },
        ...unitless,
      }),
      expect.objectContaining({
        id: "bank",
        unit: "CURRENCY",
        currency: "CHF",
      }),
    ]),
  );

  await mutations.updateAccount({
    data: { ...salary, nameTranslations: { es: "Sueldo" } },
  });
  const { getBookNames } = await import("./accounts/accounts-queries");
  const names = await getBookNames({ data: { accountBookId: bookId } });
  expect(names.accounts.find(({ id }) => id === salary.id)).toMatchObject({
    name: "Salary",
    nameTranslations: { es: "Sueldo" },
    groupId: "job",
  });
  expect(originalBookings).toHaveLength(2);
  expect(await readBookings()).toEqual(originalBookings);
});

it("rejects unit fields on direct category inserts and updates", async () => {
  await expect(
    db.account.create({
      data: { ...income, name: "Bonus", unit: "CURRENCY" },
    }),
  ).rejects.toThrow("Account_category_unitless_check");
  await expect(
    db.account.update({
      where: { id_accountBookId: { id: "rent", accountBookId: bookId } },
      data: { tradeCurrency: "USD" },
    }),
  ).rejects.toThrow("Account_category_unitless_check");
});
