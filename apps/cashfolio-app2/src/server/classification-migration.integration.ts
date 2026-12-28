import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PrismaClient } from "../.prisma-client/client";
import { defaultAssetClassNodes } from "../shared/classification/asset-class";
import {
  customizeFlatBook,
  existingClassifications,
  legacyAssetClassNodes,
  seedExistingHierarchy,
  seedLegacyAccounts,
} from "./classification-migration.test-support";

const run = promisify(execFile);
const hierarchyMigration = "20261101120000_hierarchical_default_asset_classes";
const sharingMigration = "20261227150000_account_book_sharing";
const adminUrl = new URL(
  process.env.MUTATION_TEST_ADMIN_DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:5433/postgres",
);
if (
  !["postgresql:", "postgres:"].includes(adminUrl.protocol) ||
  !["127.0.0.1", "localhost", "postgres"].includes(adminUrl.hostname) ||
  adminUrl.pathname !== "/postgres" ||
  [...adminUrl.searchParams.keys()].some((k) => k !== "schema")
)
  throw new Error(
    "Migration tests require a local postgres maintenance database.",
  );
const name = `classification_test_${randomUUID().replaceAll("-", "")}`;
const url = new URL(adminUrl);
url.pathname = `/${name}`;
const admin = new PrismaClient({
  adapter: new PrismaPg({ connectionString: adminUrl.href }),
});
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url.href }),
});
let created = false,
  directory: string | undefined;
type Snapshot = Awaited<ReturnType<typeof existingClassifications>>;
let beforeHierarchy: Snapshot, afterHierarchy: Snapshot, beforeNames: Snapshot;
beforeAll(async () => {
  await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  created = true;
  directory = await mkdtemp(join(tmpdir(), "classification-migration-"));
  const options = {
    env: { ...process.env, DATABASE_URL: url.href },
    maxBuffer: 4 * 1024 * 1024,
  };
  const schemaDirectory = directory;
  async function deployBefore(migration: string) {
    await cp("prisma", schemaDirectory, {
      recursive: true,
      filter: (source) =>
        !source
          .split(/[\\/]/)
          .some((part) => /^\d{14}_/.test(part) && part >= migration),
    });
    await run(
      "pnpm",
      [
        "exec",
        "prisma",
        "migrate",
        "deploy",
        "--schema",
        join(schemaDirectory, "schema.prisma"),
      ],
      options,
    );
  }
  await deployBefore("20261031120000_editable_classifications");
  await seedLegacyAccounts(db);
  // Apply the original classifications migration before testing the new defaults.
  await deployBefore(hierarchyMigration);
  await customizeFlatBook(db);
  beforeHierarchy = await existingClassifications(db);
  // Sharing sorts before the default-name migration. Seed all legacy books first.
  await deployBefore(sharingMigration);
  afterHierarchy = await existingClassifications(db);
  await seedExistingHierarchy(db);
  beforeNames = await existingClassifications(db);
  await db.$executeRaw`INSERT INTO "User" ("id","externalId","updatedAt") VALUES ('owner','owner',NOW())`;
  await db.$executeRaw`INSERT INTO "UserAccountBookLink" ("userId","accountBookId") SELECT 'owner',id FROM "AccountBook"`;
  await run("pnpm", ["exec", "prisma", "migrate", "deploy"], options);
});
afterAll(async () => {
  await db.$disconnect();
  if (created)
    await admin.$executeRawUnsafe(`DROP DATABASE "${name}" WITH (FORCE)`);
  await admin.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
});
it("preserves existing schemes, customized trees, assignments and cache revisions in the hierarchy migration", () => {
  expect(afterHierarchy).toEqual(beforeHierarchy);
});
it("backfills only exact built-in names and preserves all existing nodes and assignments", async () => {
  const after = await existingClassifications(db);
  expect(after).toEqual({
    ...beforeNames,
    books: beforeNames.books.map(({ id }) => ({
      id,
      periodCacheRevision: expect.any(String),
    })),
  });
  for (const book of beforeNames.books) {
    expect(
      after.books.find((item) => item.id === book.id)?.periodCacheRevision,
    ).not.toBe(book.periodCacheRevision);
  }
  const nodes = await db.classificationNode.findMany({
    orderBy: [{ accountBookId: "asc" }, { id: "asc" }],
  });
  expect(nodes).toEqual(
    beforeNames.nodes.map((node) => ({
      ...node,
      nameTranslations: {},
      usesDefaultName:
        node.accountBookId !== "customized" ||
        ![
          "custom",
          "EQUITIES",
          "BANK_DEPOSITS",
          "OTHER_ASSETS",
          "FIXED_INCOME",
        ].includes(node.id),
    })),
  );
});
it("keeps legacy account and group names as fallbacks with no translations", async () => {
  const select = { name: true, nameTranslations: true };
  expect(
    await db.account.findMany({
      where: {
        accountBookId: "customized",
        id: { in: ["customized-true", "customized-false"] },
      },
      select,
      orderBy: { id: "asc" },
    }),
  ).toEqual([
    { name: "customized-false", nameTranslations: {} },
    { name: "customized-true", nameTranslations: {} },
  ]);
  expect(
    await db.accountGroup.findFirstOrThrow({
      where: { accountBookId: "customized", id: "cash" },
      select,
    }),
  ).toEqual({ name: "Cash", nameTranslations: {} });
});
it("keeps defaults on old-server moves and treats old-server renames as custom until restored", async () => {
  const where = {
    id_schemeId_accountBookId: {
      accountBookId: "hierarchy",
      schemeId: "assetClass",
      id: "EQUITIES",
    },
  };
  const write = (name: string, usesDefaultName?: boolean) =>
    db.classificationNode.update({
      where,
      data: { name, usesDefaultName, parentId: "OTHER_ASSETS" },
    });
  expect((await write("Equities")).usesDefaultName).toBe(true);
  expect((await write("Shares")).usesDefaultName).toBe(false);
  expect((await write("Equities")).usesDefaultName).toBe(false);
  const revision = async () =>
    (
      await db.accountBook.findUniqueOrThrow({
        where: { id: "hierarchy" },
        select: { periodCacheRevision: true },
      })
    ).periodCacheRevision;
  const beforeRestore = await revision();
  const restored = await db.classificationNode.update({
    where,
    data: { usesDefaultName: true },
  });
  expect(restored).toMatchObject({
    usesDefaultName: true,
    name: "Equities",
    parentId: "OTHER_ASSETS",
  });
  expect(await revision()).not.toBe(beforeRestore);
  expect((await write("My Shares")).usesDefaultName).toBe(false);
  expect((await write("Equities", true)).usesDefaultName).toBe(true);
});
it("preserves the owner of each legacy book when sharing is introduced", async () => {
  expect(
    await db.userAccountBookLink.count({
      where: {
        role: "OWNER",
        userId: "owner",
        accountBookId: { in: ["book", "customized", "hierarchy"] },
      },
    }),
  ).toBe(3);
});
it("backfills stable class IDs and preserves active and archived assignments", async () => {
  expect(
    await db.classificationScheme.findMany({
      where: { accountBookId: "book" },
    }),
  ).toEqual([{ id: "assetClass", accountBookId: "book", name: "Asset Class" }]);
  expect(
    await db.classificationNode.findMany({
      where: { accountBookId: "book" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, parentId: true, sortOrder: true },
    }),
  ).toEqual(legacyAssetClassNodes);
  const assignments = await db.accountClassification.findMany({
    where: { accountBookId: "book" },
  });
  expect(assignments).toHaveLength(16);
  for (const node of legacyAssetClassNodes)
    for (const isActive of [true, false])
      expect(assignments).toContainEqual({
        accountId: `${node.id}-${isActive}`,
        accountBookId: "book",
        schemeId: "assetClass",
        nodeId: node.id,
      });
  expect(assignments.some((a) => a.accountId === "unclassified")).toBe(false);
  const columns = await db.$queryRaw<
    Array<{ column_name: string }>
  >`SELECT column_name FROM information_schema.columns WHERE table_name='Account' AND column_name='assetClass'`;
  expect(columns).toEqual([]);
});
it("initializes every new book, enforces uniqueness, book isolation and balance eligibility", async () => {
  await db.accountBook.create({
    data: {
      id: "second",
      name: "New Book",
      userLinks: { create: { userId: "owner" } },
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01"),
    },
  });
  expect(
    await db.classificationNode.findMany({
      where: { accountBookId: "second" },
      orderBy: { id: "asc" },
      select: {
        id: true,
        name: true,
        usesDefaultName: true,
        parentId: true,
        sortOrder: true,
      },
    }),
  ).toEqual(
    defaultAssetClassNodes.toSorted((a, b) => a.id.localeCompare(b.id)),
  );
  await db.account.create({
    data: {
      id: "parent-assigned",
      accountBookId: "second",
      name: "Broad Equities",
      type: "BALANCE",
      unit: "CURRENCY",
      currency: "CHF",
    },
  });
  await expect(
    db.accountClassification.create({
      data: {
        accountId: "parent-assigned",
        accountBookId: "second",
        schemeId: "assetClass",
        nodeId: "EQUITIES",
      },
    }),
  ).resolves.toMatchObject({ nodeId: "EQUITIES" });
  await expect(
    db.accountClassification.create({
      data: {
        accountBookId: "second",
        accountId: "unclassified",
        schemeId: "assetClass",
        nodeId: "EQUITIES",
      },
    }),
  ).rejects.toThrow();
  await expect(
    db.accountClassification.create({
      data: {
        accountBookId: "book",
        accountId: "EQUITIES-true",
        schemeId: "assetClass",
        nodeId: "FIXED_INCOME",
      },
    }),
  ).rejects.toThrow();
  const equity = await db.account.findFirstOrThrow({
    where: { accountBookId: "book", type: "EQUITY" },
  });
  await expect(
    db.accountClassification.create({
      data: {
        accountBookId: "book",
        accountId: equity.id,
        schemeId: "assetClass",
        nodeId: "EQUITIES",
      },
    }),
  ).rejects.toThrow();
});
it("tracks revision changes for classification edits and supports cascading book deletion with nested assigned classes", async () => {
  const revision = async () =>
    (await db.accountBook.findUniqueOrThrow({ where: { id: "second" } }))
      .periodCacheRevision;
  const before = await revision();
  await db.classificationNode.create({
    data: {
      id: "child",
      accountBookId: "second",
      schemeId: "assetClass",
      name: "Child",
      parentId: "EQUITIES",
      sortOrder: 0,
    },
  });
  expect(await revision()).not.toBe(before);
  await db.account.create({
    data: {
      id: "assigned",
      accountBookId: "second",
      name: "Assigned",
      type: "BALANCE",
      unit: "CURRENCY",
      currency: "CHF",
    },
  });
  await db.accountClassification.create({
    data: {
      accountBookId: "second",
      accountId: "assigned",
      schemeId: "assetClass",
      nodeId: "child",
    },
  });
  const assignedRevision = await revision();
  await db.classificationNode.update({
    where: {
      id_schemeId_accountBookId: {
        id: "child",
        accountBookId: "second",
        schemeId: "assetClass",
      },
    },
    data: {
      name: "Renamed",
      parentId: "CASH_AND_CASH_EQUIVALENTS",
      sortOrder: 2,
    },
  });
  expect(await revision()).not.toBe(assignedRevision);
  await db.accountBook.delete({ where: { id: "second" } });
  expect(
    await db.classificationNode.count({ where: { accountBookId: "second" } }),
  ).toBe(0);
  expect(
    await db.accountClassification.count({
      where: { accountBookId: "second" },
    }),
  ).toBe(0);
});
