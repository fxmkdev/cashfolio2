import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "../../../.prisma-client/client";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import {
  PeriodRevisionChanged,
  type PeriodCommonInputs,
} from "./period-common-inputs.server";
import * as cashFlow from "./period-base-data-cash-flow-transactions.server";
import type { PeriodBaseDataSnapshot } from "./period-base-data-loader.server";
import { generateStagingDataset } from "../../../staging-seed/dataset";
import { insertSeedBooks } from "../../../staging-seed/writer";

const run = promisify(execFile);
// Match the mutation suite's safety boundary: only a disposable local database.
const adminUrl = new URL(
  process.env.MUTATION_TEST_ADMIN_DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:5433/postgres",
);
if (
  !["postgresql:", "postgres:"].includes(adminUrl.protocol) ||
  !["127.0.0.1", "localhost", "postgres"].includes(adminUrl.hostname) ||
  adminUrl.pathname !== "/postgres" ||
  [...adminUrl.searchParams.keys()].some((key) => key !== "schema")
) {
  throw new Error(
    "MUTATION_TEST_ADMIN_DATABASE_URL must target a local postgres maintenance database without routing options.",
  );
}
const databaseName = `period_snapshot_test_${randomUUID().replaceAll("-", "")}`;
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${databaseName}`;
const admin = new PrismaClient({
  adapter: new PrismaPg({ connectionString: adminUrl.href }),
});
const writer = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl.href }),
});
let databaseCreated = false;
let applicationDb: PrismaClient | undefined;
let loadSnapshot: (typeof import("./period-base-data-loader.server"))["loadPeriodBaseDataSnapshot"];
const bookId = "snapshot-book";
const day = new Date("2026-02-10T00:00:00Z");

function deposit(id: string, amount = 1) {
  return {
    id,
    accountBook: { connect: { id: bookId } },
    description: id,
    bookings: {
      create: [
        ["cash", amount],
        ["income", -amount],
      ].map(([accountId, value]) => ({
        id: `${id}-${accountId}`,
        accountBook: { connect: { id: bookId } },
        account: {
          connect: {
            id_accountBookId: { id: String(accountId), accountBookId: bookId },
          },
        },
        date: day,
        description: "",
        unit: Unit.CURRENCY,
        currency: "CHF",
        value: Number(value),
      })),
    },
  };
}

/** Pause after balances, or after the first cash-flow page, using the real tx. */
async function readDuringCommit(
  commit: () => Promise<unknown>,
  betweenPages = false,
  commonInputs?: PeriodCommonInputs,
): Promise<PeriodBaseDataSnapshot> {
  let started!: () => void;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = cashFlow.loadPeriodCashFlowTransactionsRaw;
  const spy = vi
    .spyOn(cashFlow, "loadPeriodCashFlowTransactionsRaw")
    .mockImplementationOnce(async (args, db) => {
      if (!betweenPages) {
        started();
        await gate;
        return original(args, db);
      }
      let pages = 0;
      const findMany = (async (
        query: Parameters<typeof db.transaction.findMany>[0],
      ) => {
        const rows = await db.transaction.findMany(query);
        if (++pages === 1) {
          started();
          await gate;
        }
        return rows;
      }) as typeof db.transaction.findMany;
      return original(args, { transaction: { findMany } });
    });
  const reading = loadSnapshot({
    accountBookId: bookId,
    period: "2026-02",
    commonInputs,
  });
  // Attach rejection handling immediately, including failures before the gate.
  const outcome = reading.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  try {
    await Promise.race([ready, reading]);
    await commit();
  } finally {
    release();
    await outcome;
    spy.mockRestore();
  }
  return reading;
}

async function historyInputs() {
  const { loadPeriodHistoryPointContext, loadHistoryCommonInputs } =
    await import("../history/period-history-point-context.server");
  return loadHistoryCommonInputs(
    await loadPeriodHistoryPointContext({ accountBookId: bookId }),
  );
}

function cashBalance(snapshot: PeriodBaseDataSnapshot) {
  return (
    snapshot.data.endOfPeriodRawBalances
      .find((row) => row.accountId === "cash")
      ?.rawBalance.toString() ?? "0"
  );
}

describe("period read consistency against disposable PostgreSQL", () => {
  beforeAll(async () => {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    await run("pnpm", ["exec", "prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: databaseUrl.href },
      maxBuffer: 4 * 1024 * 1024,
    });
    process.env.DATABASE_URL = databaseUrl.href;
    applicationDb = (await import("../../../prisma.server")).prisma;
    loadSnapshot = (await import("./period-base-data-loader.server"))
      .loadPeriodBaseDataSnapshot;
  });
  beforeEach(async () => {
    await writer.accountBook.deleteMany();
    await writer.accountBook.create({
      data: {
        id: bookId,
        name: "Snapshot Book",
        referenceCurrency: "CHF",
        startDate: new Date("2026-01-01T00:00:00Z"),
      },
    });
    await writer.account.createMany({
      data: [
        {
          id: "cash",
          name: "Cash",
          accountBookId: bookId,
          type: AccountType.BALANCE,
          unit: Unit.CURRENCY,
          currency: "CHF",
          isCashAccount: true,
        },
        {
          id: "income",
          name: "Income",
          accountBookId: bookId,
          type: AccountType.EQUITY,
          equityAccountSubtype: EquityAccountSubtype.INCOME,
        },
      ],
    });
  });
  afterAll(async () => {
    await Promise.all([writer.$disconnect(), applicationDb?.$disconnect()]);
    if (databaseCreated)
      await admin.$executeRawUnsafe(
        `DROP DATABASE "${databaseName}" WITH (FORCE)`,
      );
    await admin.$disconnect();
  });

  it("rejects settings changed between the History context, metadata completion and a period read", async () => {
    const { loadPeriodHistoryPointContext, loadHistoryCommonInputs } =
      await import("../history/period-history-point-context.server");
    const context = await loadPeriodHistoryPointContext({
      accountBookId: bookId,
    });
    const commonInputs = await loadHistoryCommonInputs(context);
    await writer.accountBook.update({
      where: { id: bookId },
      data: {
        referenceCurrency: "EUR",
        startDate: new Date("2026-01-15T00:00:00Z"),
      },
    });
    await expect(loadHistoryCommonInputs(context)).rejects.toBeInstanceOf(
      PeriodRevisionChanged,
    );
    await expect(
      loadSnapshot({ accountBookId: bookId, period: "2026-02", commonInputs }),
    ).rejects.toBeInstanceOf(PeriodRevisionChanged);
    const next = await historyInputs();
    expect(next.holdingAccountIds).toEqual(["cash"]);
    expect(next.accountBookStartDate).toEqual(new Date("2026-01-15T00:00:00Z"));
  });

  it.each(["assignment", "subtype"] as const)(
    "rejects a changed %s between History periods",
    async (change) => {
      await writer.transaction.create({ data: deposit("first", 100) });
      const commonInputs = await historyInputs();
      const args = { accountBookId: bookId, commonInputs };
      const first = await loadSnapshot({ ...args, period: "2026-01" });
      expect(first.revision).toBe(commonInputs.revision);
      if (change === "assignment") {
        await writer.accountClassification.create({
          data: {
            accountBookId: bookId,
            schemeId: "assetClass",
            accountId: "cash",
            nodeId: "BANK_DEPOSITS",
          },
        });
      } else {
        await writer.account.update({
          where: { id_accountBookId: { accountBookId: bookId, id: "income" } },
          data: { equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES },
        });
      }
      await expect(
        loadSnapshot({ ...args, period: "2026-02" }),
      ).rejects.toBeInstanceOf(PeriodRevisionChanged);
      const fresh = await historyInputs();
      const result = await loadSnapshot({
        accountBookId: bookId,
        period: "2026-02",
        commonInputs: fresh,
      });
      expect(result).toEqual(
        await loadSnapshot({ accountBookId: bookId, period: "2026-02" }),
      );
      if (change === "assignment")
        expect(result.data.baseAssetLiabilityAccounts[0].assetClassId).toBe(
          "BANK_DEPOSITS",
        );
      else expect(result.data.equityBookings).toEqual([]);
    },
  );

  it("keeps shared History inputs valid after a rolled-back change", async () => {
    const commonInputs = await historyInputs();
    const args = { accountBookId: bookId, period: "2026-02", commonInputs };
    const before = await loadSnapshot(args);
    await expect(
      writer.$transaction(async (tx) => {
        await tx.transaction.create({ data: deposit("rolled-back", 100) });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await loadSnapshot(args)).toEqual(before);
  });

  it("keeps account-page metadata, selectors, and balances in the same snapshot", async () => {
    const treeData = await import("../../accounts/queries/tree-data.server");
    const { queryAccountsPageData } =
      await import("../../accounts/queries/page.server");
    let started!: () => void;
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = treeData.fetchAccountTreeMetadata;
    const spy = vi
      .spyOn(treeData, "fetchAccountTreeMetadata")
      .mockImplementationOnce(async (...args) => {
        const metadata = await original(...args);
        started();
        await gate;
        return metadata;
      });
    const reading = queryAccountsPageData({
      accountBookId: bookId,
      type: AccountType.BALANCE,
      accountState: "all",
    });
    const outcome = reading.then(
      () => undefined,
      () => undefined,
    );
    try {
      await Promise.race([ready, reading]);
      await writer.$transaction(async (tx) => {
        await tx.account.update({
          where: { id_accountBookId: { id: "cash", accountBookId: bookId } },
          data: { name: "Renamed Cash" },
        });
        await tx.transaction.create({
          data: deposit("account-page-deposit", 100),
        });
      });
    } finally {
      release();
      await outcome;
      spy.mockRestore();
    }
    const earlier = await reading;
    expect(earlier.rows.find((row) => row.id === "cash")).toMatchObject({
      name: "Cash",
      balance: 0,
    });
    expect(earlier.existingNodes.find((row) => row.id === "cash")?.name).toBe(
      "Cash",
    );
    const later = await queryAccountsPageData({
      accountBookId: bookId,
      type: AccountType.BALANCE,
      accountState: "all",
    });
    expect(later.rows.find((row) => row.id === "cash")).toMatchObject({
      name: "Renamed Cash",
      balance: 100,
    });
    expect(later.existingNodes.find((row) => row.id === "cash")?.name).toBe(
      "Renamed Cash",
    );
  });

  it("keeps pre-deposit balances and bookings together while a writer commits independently", async () => {
    const before = await writer.accountBook.findUniqueOrThrow({
      where: { id: bookId },
    });
    const snapshot = await readDuringCommit(() =>
      writer.transaction.create({ data: deposit("deposit", 100) }),
    );
    expect(snapshot.revision).toBe(before.periodCacheRevision);
    expect(cashBalance(snapshot)).toBe("0");
    expect(snapshot.data.cashFlowTransactions).toEqual([]);
    expect(snapshot.data.equityBookings).toEqual([]);
    expect(snapshot.data.executionResidualTransactions).toEqual([]);
    const next = await loadSnapshot({
      accountBookId: bookId,
      period: "2026-02",
    });
    expect(next.revision).not.toBe(snapshot.revision);
    expect(cashBalance(next)).toBe("100");
    expect(next.data.cashFlowTransactions.map((row) => row.id)).toEqual([
      "deposit",
    ]);
    expect(next.data.equityBookings[0].value.toString()).toBe("-100");
    expect(
      next.data.executionResidualTransactions.map((row) => row.id),
    ).toEqual(["deposit"]);
  });

  it("keeps settings and account classification from the same snapshot", async () => {
    const snapshot = await readDuringCommit(() =>
      writer.accountBook.update({
        where: { id: bookId },
        data: {
          referenceCurrency: "EUR",
          startDate: new Date("2026-01-15T00:00:00Z"),
        },
      }),
    );
    expect(snapshot.data.referenceCurrency).toBe("CHF");
    expect(snapshot.data.selection.minPeriodDate).toEqual(
      new Date("2026-01-01T00:00:00Z"),
    );
    expect(snapshot.data.holdingAccountsResolved).toEqual([]);
    const next = await loadSnapshot({
      accountBookId: bookId,
      period: "2026-02",
    });
    expect(next.data.referenceCurrency).toBe("EUR");
    expect(next.data.selection.minPeriodDate).toEqual(
      new Date("2026-01-15T00:00:00Z"),
    );
    expect(next.data.holdingAccountsResolved.map((row) => row.id)).toEqual([
      "cash",
    ]);
    expect(next.revision).not.toBe(snapshot.revision);
  });

  it("keeps transaction subtype filters in the snapshot when an account is reclassified", async () => {
    await writer.transaction.create({ data: deposit("deposit", 100) });
    const snapshot = await readDuringCommit(() =>
      writer.account.update({
        where: { id_accountBookId: { id: "income", accountBookId: bookId } },
        data: { equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES },
      }),
    );
    expect(snapshot.data.cashFlowTransactions.map((row) => row.id)).toEqual([
      "deposit",
    ]);
    expect(
      snapshot.data.executionResidualTransactions.map((row) => row.id),
    ).toEqual(["deposit"]);
    expect(snapshot.data.equityBookings[0].equityAccountSubtype).toBe(
      EquityAccountSubtype.INCOME,
    );
    const next = await loadSnapshot({
      accountBookId: bookId,
      period: "2026-02",
    });
    expect(next.data.cashFlowTransactions).toEqual([]);
    expect(next.data.executionResidualTransactions).toEqual([]);
    expect(next.data.equityBookings).toEqual([]);
  });

  it.each(["standalone", "History"] as const)(
    "retains deleted rows and excludes new rows when a mutation commits between %s pages",
    async (mode) => {
      const ids = Array.from(
        { length: 201 },
        (_, i) => `deposit-${String(i).padStart(3, "0")}`,
      );
      await writer.$transaction(async (tx) => {
        await tx.transaction.createMany({
          data: ids.map((id) => ({
            id,
            accountBookId: bookId,
            description: id,
          })),
        });
        await tx.booking.createMany({
          data: ids.flatMap((id) => [
            {
              id: `${id}-cash`,
              accountBookId: bookId,
              transactionId: id,
              accountId: "cash",
              date: day,
              description: "",
              unit: Unit.CURRENCY,
              currency: "CHF",
              value: 1,
            },
            {
              id: `${id}-income`,
              accountBookId: bookId,
              transactionId: id,
              accountId: "income",
              date: day,
              description: "",
              unit: Unit.CURRENCY,
              currency: "CHF",
              value: -1,
            },
          ]),
        });
      });
      const snapshot = await readDuringCommit(
        () =>
          writer.$transaction(async (tx) => {
            await tx.transaction.delete({
              where: {
                id_accountBookId: { id: "deposit-200", accountBookId: bookId },
              },
            });
            await tx.transaction.create({ data: deposit("deposit-new", 2) });
          }),
        true,
        mode === "History" ? await historyInputs() : undefined,
      );
      expect(cashBalance(snapshot)).toBe("201");
      expect(snapshot.data.cashFlowTransactions.map((row) => row.id)).toEqual(
        ids,
      );
      const next = await loadSnapshot({
        accountBookId: bookId,
        period: "2026-02",
      });
      expect(cashBalance(next)).toBe("202");
      expect(next.data.cashFlowTransactions.map((row) => row.id)).toEqual([
        ...ids.slice(0, 200),
        "deposit-new",
      ]);
    },
  );

  it("loads concurrent yearly household snapshots before PostgreSQL has statistics for the new book", async () => {
    // Freeze statistics in this disposable database to reproduce the interval
    // between a large seed/import and autovacuum's next ANALYZE. Statistics for
    // existing books underestimate rows in a newly inserted book and used to
    // produce repeated whole-book scans in subtype exclusion joins.
    for (const table of ["Booking", "Account", "Transaction"]) {
      await writer.$executeRawUnsafe(
        `ALTER TABLE "${table}" SET (autovacuum_enabled = false)`,
      );
    }
    const dataset = generateStagingDataset(new Date("2026-10-10T00:00:00Z"));
    for (let index = 0; index < 8; index++) {
      await writer.$transaction((tx) => insertSeedBooks(tx, dataset, []), {
        timeout: 120_000,
      });
    }
    for (const table of ["Booking", "Account", "Transaction"]) {
      await writer.$executeRawUnsafe(`ANALYZE "${table}"`);
    }
    const seeded = await writer.$transaction(
      (tx) => insertSeedBooks(tx, dataset, []),
      { timeout: 120_000 },
    );
    const household = seeded.books.find((book) => book.key === "household")!;
    const snapshots = await Promise.all(
      ["2023", "2024", "2025", "2026"].map((period) =>
        loadSnapshot({ accountBookId: household.id, period }),
      ),
    );
    for (const snapshot of snapshots) {
      expect(snapshot.revision).toBe(snapshots[0].revision);
      expect(snapshot.data.cashFlowTransactions.length).toBeGreaterThan(100);
      expect(snapshot.data.holdingTransactions.length).toBeGreaterThan(0);
      expect(
        snapshot.data.executionResidualTransactions.length,
      ).toBeGreaterThan(100);
      expect(
        snapshot.data.equityBookings.every(
          (booking) =>
            booking.equityAccountSubtype !==
            EquityAccountSubtype.OPENING_BALANCES,
        ),
      ).toBe(true);
      for (const rows of [
        snapshot.data.cashFlowTransactions,
        snapshot.data.holdingTransactions,
        snapshot.data.executionResidualTransactions,
      ]) {
        expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      }
    }
    // Exercise multiple cash-flow and residual pages within the unchanged
    // production 30-second snapshot timeout, as a cold yearly History does.
    expect(snapshots[1].data.cashFlowTransactions.length).toBeGreaterThan(200);
    expect(
      snapshots[1].data.executionResidualTransactions.length,
    ).toBeGreaterThan(200);
  }, 90_000);
});
