import type { PrismaClient } from "../.prisma-client/client";

// Historical enum values and flat defaults must not follow today's taxonomy.
export const legacyAssetClassNodes = Object.entries({
  CASH_AND_CASH_EQUIVALENTS: "Cash & Cash Equivalents",
  EQUITIES: "Equities",
  FIXED_INCOME: "Fixed Income",
  REAL_ESTATE: "Real Estate",
  COMMODITIES_AND_PRECIOUS_METALS: "Commodities & Precious Metals",
  DIGITAL_ASSETS: "Digital Assets",
  ALTERNATIVE_INVESTMENTS: "Alternative Investments",
  OTHER_ASSETS: "Other Assets",
}).map(([id, name], sortOrder) => ({ id, name, parentId: null, sortOrder }));

export async function existingClassifications(db: PrismaClient) {
  return {
    schemes: await db.classificationScheme.findMany({
      orderBy: [{ accountBookId: "asc" }, { id: "asc" }],
    }),
    nodes: await db.classificationNode.findMany({
      select: {
        id: true,
        schemeId: true,
        accountBookId: true,
        name: true,
        parentId: true,
        sortOrder: true,
      },
      orderBy: [{ accountBookId: "asc" }, { id: "asc" }],
    }),
    assignments: await db.accountClassification.findMany({
      orderBy: [{ accountBookId: "asc" }, { accountId: "asc" }],
    }),
    books: await db.accountBook.findMany({
      orderBy: { id: "asc" },
      select: { id: true, periodCacheRevision: true },
    }),
  };
}

export async function seedLegacyAccounts(db: PrismaClient) {
  await db.accountBook.create({
    select: { id: true },
    data: {
      id: "book",
      name: "Old Book",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01"),
    },
  });
  for (const node of legacyAssetClassNodes)
    for (const isActive of [true, false]) {
      const id = `${node.id}-${isActive}`;
      await db.$executeRaw`INSERT INTO "Account" ("id","accountBookId","name","type","unit","currency","assetClass","isActive","updatedAt") VALUES (${id},'book',${id},'BALANCE','CURRENCY','CHF',${node.id}::"AssetClass",${isActive},NOW())`;
    }
  await db.$executeRaw`INSERT INTO "Account" ("id","accountBookId","name","type","unit","currency","updatedAt") VALUES ('unclassified','book','Unclassified','BALANCE','CURRENCY','CHF',NOW())`;
}

export async function customizeFlatBook(db: PrismaClient) {
  await db.accountBook.create({
    select: { id: true },
    data: {
      id: "customized",
      name: "Customized Existing Book",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01"),
    },
  });
  await db.classificationScheme.update({
    where: {
      id_accountBookId: { id: "assetClass", accountBookId: "customized" },
    },
    data: { name: "My Asset Classes" },
  });
  await db.classificationNode.update({
    select: { id: true },
    where: {
      id_schemeId_accountBookId: {
        id: "EQUITIES",
        schemeId: "assetClass",
        accountBookId: "customized",
      },
    },
    data: { name: "My Shares", sortOrder: 10 },
  });
  await db.classificationNode.update({
    select: { id: true },
    where: {
      id_schemeId_accountBookId: {
        id: "OTHER_ASSETS",
        schemeId: "assetClass",
        accountBookId: "customized",
      },
    },
    data: {
      name: "Collectibles",
      parentId: "ALTERNATIVE_INVESTMENTS",
      sortOrder: 4,
    },
  });
  // Even a custom node colliding with a new default ID must remain untouched.
  await db.$executeRaw`INSERT INTO "ClassificationNode" ("id", "accountBookId", "schemeId", "name", "parentId", "sortOrder")
    VALUES ('BANK_DEPOSITS', 'customized', 'assetClass', 'My Custom Holding', 'EQUITIES', 3)`;
  await db.classificationNode.delete({
    select: { id: true },
    where: {
      id_schemeId_accountBookId: {
        id: "REAL_ESTATE",
        schemeId: "assetClass",
        accountBookId: "customized",
      },
    },
  });
  await db.$executeRaw`INSERT INTO "AccountGroup" ("id", "accountBookId", "name", "type", "updatedAt")
    VALUES ('cash', 'customized', 'Cash', 'BALANCE', NOW())`;
  await assignCustomClasses(db);
}

async function assignCustomClasses(db: PrismaClient) {
  for (const isActive of [true, false]) {
    const id = `customized-${isActive}`;
    // The current Prisma client would reference nameTranslations before it exists.
    await db.$executeRaw`INSERT INTO "Account" ("id", "accountBookId", "name", "type", "unit", "currency", "isActive", "updatedAt")
      VALUES (${id}, 'customized', ${id}, 'BALANCE', 'CURRENCY', 'CHF', ${isActive}, NOW())`;
    await db.accountClassification.create({
      data: {
        accountId: id,
        accountBookId: "customized",
        schemeId: "assetClass",
        nodeId: isActive ? "BANK_DEPOSITS" : "OTHER_ASSETS",
      },
    });
  }
}

export async function seedExistingHierarchy(db: PrismaClient) {
  await db.accountBook.create({
    select: { id: true },
    data: {
      id: "hierarchy",
      name: "Existing Hierarchy",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01"),
    },
  });
  await db.$executeRaw`INSERT INTO "ClassificationNode" ("id", "accountBookId", "schemeId", "name", "parentId", "sortOrder")
    VALUES ('custom', 'customized', 'assetClass', 'Equities', 'EQUITIES', 2)`;
  await db.$executeRaw`UPDATE "ClassificationNode" SET "name" = 'fixed income'
    WHERE "accountBookId" = 'customized' AND "id" = 'FIXED_INCOME'`;
  await db.$executeRaw`UPDATE "ClassificationNode" SET "name" = 'Shares'
    WHERE "accountBookId" = 'hierarchy' AND "id" = 'EQUITIES'`;
  await db.$executeRaw`UPDATE "ClassificationNode" SET "name" = 'Equities'
    WHERE "accountBookId" = 'hierarchy' AND "id" = 'EQUITIES'`;
}
