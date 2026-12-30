import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, vi } from "vitest";
import { PrismaClient } from "../../../.prisma-client/client";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";

vi.mock("../../valuation/rate-lookups.server", () => {
  const quote = async ({ date }: { date: Date }) => ({
    rate: toMoney(date.getUTCDate() % 2 ? "1.125" : "0.98"),
    source: "timeSeries",
  });
  const rate = async (args: { date: Date }) => (await quote(args)).rate;
  return {
    getCurrencyExchangeRate: rate,
    getCryptocurrencyToCurrencyExchangeRate: rate,
    getSecurityToCurrencyExchangeRate: rate,
    getCurrencyExchangeRateDetails: quote,
    getCryptocurrencyToCurrencyExchangeRateDetails: quote,
    getSecurityToCurrencyExchangeRateDetails: quote,
  };
});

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
export const writer = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl.href }),
});
let databaseCreated = false;
let applicationDb: PrismaClient | undefined;
export let loadSnapshot: (typeof import("./period-base-data-loader.server"))["loadPeriodBaseDataSnapshot"];
export const bookId = "snapshot-book";
export const day = new Date("2026-02-10T00:00:00Z");

export function deposit(id: string, amount = 1) {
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

export function usePeriodDatabase() {
  beforeAll(async () => {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    await run("pnpm", ["exec", "prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: databaseUrl.href },
      maxBuffer: 4 * 1024 * 1024,
    });
    vi.stubEnv("DATABASE_URL", databaseUrl.href);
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
        userLinks: {
          create: {
            user: {
              connectOrCreate: {
                where: { externalId: "fixture-owner" },
                create: { externalId: "fixture-owner" },
              },
            },
          },
        },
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
    vi.unstubAllEnvs();
  });
}
