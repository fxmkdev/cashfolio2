import { ARCHIVE_PREFIX } from "../../../valuation/keys";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { createClient } from "redis";
import { afterAll, beforeAll, vi } from "vitest";
import { usePeriodDatabase } from "../../base-data/period-database.test-support";
import { fixtureResponse, resetProviders } from "./http";
import {
  ARCHIVE_TTL_SECONDS,
  VALUATION_SERIES_RETENTION_MS,
} from "../../../valuation/constants";

// The only Redis connection is to a fresh child on our private socket.
// Never read REDIS_URL or clear a server supplied by the caller.
async function startRedis() {
  const dir = await mkdtemp("/tmp/period-read-");
  const path = join(dir, "redis.sock");
  const server = spawn(
    "redis-server",
    [
      "--port",
      "0",
      "--unixsocket",
      path,
      "--save",
      "",
      "--appendonly",
      "no",
      "--dir",
      dir,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const client = createClient({
    RESP: 2,
    socket: { path, reconnectStrategy: false },
    commandOptions: { timeout: 1000 },
  });
  const exited = once(server, "exit");
  async function stop() {
    if (client.isOpen) client.destroy();
    if (server.kill()) await exited;
    await rm(dir, { recursive: true, force: true });
  }
  try {
    await Promise.race([
      new Promise<void>((resolve) => {
        let log = "";
        server.stdout.on("data", (data: Buffer) => {
          log = (log + data.toString()).slice(-512);
          if (log.includes("Ready to accept connections")) resolve();
        });
      }),
      exited.then(() => {
        throw new Error("Benchmark Redis exited during startup");
      }),
    ]);
    await client.connect();
    return { client, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

let redis: Awaited<ReturnType<typeof startRedis>>;
export const clearCaches = () => {
  resetProviders();
  return redis.client.flushDb();
};
export const transport = { invoke: (read: () => Promise<unknown>) => read() };
export const peak = new Int32Array(new SharedArrayBuffer(4));

export const counters = {
  sql: 0,
  quotes: 0,
  hits: 0,
  baseHits: 0,
  bases: [] as unknown[],
};
vi.mock("../../../../redis.server", () => ({
  getRedisClient: async () => redis.client,
}));
vi.mock("../../../../prisma.server", async () => {
  const { PrismaClient } = await import("../../../../.prisma-client/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const connectionString = process.env.DATABASE_URL;
  if (
    !connectionString ||
    !/^\/period_snapshot_test_[a-f0-9]+$/.test(
      new URL(connectionString).pathname,
    )
  )
    throw new Error("Expected disposable database");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: [{ emit: "event", level: "query" }],
  });
  prisma.$on("query", () => {
    counters.sql++;
  });
  return { prisma };
});
vi.mock("../../../../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: async () => ({ userId: "benchmark" }),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: (validate: (input: unknown) => unknown) => ({
      handler:
        (read: (args: { data: unknown }) => Promise<unknown>) =>
        ({ data }: { data: unknown }) =>
          transport.invoke(() => read({ data: validate(data) })),
    }),
  }),
}));

vi.mock("../../../valuation/provider-usage-db.server", () => ({
  writeProviderUsage: async () => {},
}));
vi.mock(import("../../../valuation/provider-logging"), async (original) => ({
  ...(await original()),
  logProviderInfo: () => {},
}));
// Homebrew Redis has no TS module. Model TS.ADD retention relative to
// the newest sample and TS.REVRANGE predecessor reads in a sorted set.
vi.mock(import("../../../valuation/cache.server"), async (original) => ({
  ...(await original()),
  async getCachedRate(key: string, timestamp: number) {
    const options = {
      BY: "SCORE",
      REV: true,
      LIMIT: { offset: 0, count: 1 },
    } as const;
    const [sample] = key.startsWith(ARCHIVE_PREFIX)
      ? await readArchive(key, timestamp, options)
      : await redis.client.zRangeWithScores(key, timestamp, "-inf", options);
    if (!sample) return null;
    if (sample.score === timestamp) counters.quotes++;
    return {
      rate: Number(sample.value.split(":")[1]),
      timestamp: sample.score,
    };
  },
  async storeCachedRate(key: string, timestamp: number, rate: number) {
    const point = { score: timestamp, value: `${timestamp}:${rate}` };
    if (key.startsWith(ARCHIVE_PREFIX)) {
      await redis.client
        .multi()
        .expire(key, 0, "NX")
        .zAdd(key, point)
        .expire(key, ARCHIVE_TTL_SECONDS, "NX")
        .exec();
      return;
    }
    const [latest] = await redis.client.zRangeWithScores(key, -1, -1);
    const floor =
      Math.max(timestamp, latest?.score ?? 0) - VALUATION_SERIES_RETENTION_MS;
    if (timestamp < floor)
      throw new Error("TSDB: Timestamp is older than retention");
    await redis.client.zAdd(key, point);
    await redis.client.zRemRangeByScore(key, "-inf", floor - 1);
  },
}));

async function readArchive(
  key: string,
  timestamp: number,
  options: Parameters<typeof redis.client.zRangeWithScores>[3],
) {
  if (!(await redis.client.exists(key))) return [];
  const [ttl, samples] = await redis.client
    .multi()
    .pTTL(key)
    .zRangeWithScores(key, timestamp, "-inf", options)
    .execTyped();
  if (ttl === -1) await redis.client.expire(key, 0, "NX");
  return ttl > 0 && ttl <= ARCHIVE_TTL_SECONDS * 1000 ? samples : [];
}

function isBase(value: unknown) {
  return !!value && typeof value === "object" && "equityBookings" in value;
}
vi.mock(import("../../../money-cache-read"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    async readValidatedMoneyCache<T>(
      args: Parameters<typeof actual.readValidatedMoneyCache<T>>[0],
    ) {
      const result = await actual.readValidatedMoneyCache(args);
      if (isBase(result)) counters.baseHits++;
      else if (result && typeof result === "object" && "totalReturn" in result)
        counters.hits++;
      return result;
    },
  };
});
vi.mock(import("../../../money-cache-codec"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    encodeMoneyCache(value: unknown) {
      const encoded = actual.encodeMoneyCache(value);
      if (isBase(value)) counters.bases.push(encoded);
      return encoded;
    },
  };
});

export function useBenchmark() {
  let sampler: Worker | undefined;
  beforeAll(async () => {
    vi.stubGlobal("fetch", fixtureResponse);
    vi.stubEnv("PERIOD_BASE_CACHE_ENV", "benchmark");
    vi.doUnmock("../../../valuation/rate-lookups.server");
    redis = await startRedis();
    sampler = new Worker(join(import.meta.dirname, "rss-worker.ts"), {
      workerData: peak,
    });
    await once(sampler, "message");
  });
  usePeriodDatabase();
  afterAll(async () => {
    await sampler?.terminate();
    await redis?.stop();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
}
