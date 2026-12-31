import { redisClientOptions } from "../../../../redis.server";
import { createId } from "@paralleldrive/cuid2";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { createClient } from "redis";
import { afterAll, beforeAll, expect, vi } from "vitest";
import { usePeriodDatabase } from "../../base-data/period-database.test-support";
import { fixtureResponse, resetProviders } from "./http";

// Mirror the repository app role on a disposable socket. Only fixture setup,
// diagnostics and resets use the unrestricted connection.
async function appRules() {
  const script = await readFile(
    join(
      import.meta.dirname,
      "../../../../../../../infra/cashfolio-redis/entrypoint.sh",
    ),
    "utf8",
  );
  const match = /^user cashfolio-app on #\S+ (.+)$/m.exec(script);
  if (!match) throw new Error("Could not determine the Redis app ACL.");
  return match[1];
}

async function waitForRedis(
  server: ReturnType<typeof spawn>,
  exited: Promise<unknown>,
) {
  await Promise.race([
    new Promise<void>((resolve) => {
      let log = "";
      server.stdout!.on("data", (data: Buffer) => {
        log = (log + data.toString()).slice(-512);
        if (log.includes("Ready to accept connections")) resolve();
      });
    }),
    exited.then(() => {
      throw new Error("Benchmark Redis exited during startup");
    }),
  ]);
}

function launchRedis(dir: string, path: string, acl: string) {
  const module = process.env.PERIOD_READ_REDIS_MODULE;
  return spawn(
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
      "--aclfile",
      acl,
      ...(module ? ["--loadmodule", module] : []),
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
}
async function startRedis() {
  const rules = await appRules();
  const dir = await mkdtemp("/tmp/period-read-");
  const path = join(dir, "redis.sock");
  const socket = { path, reconnectStrategy: false } as const;
  const username = "cashfolio-app";
  const password = createId();
  const adminPassword = createId();
  const acl = join(dir, "users.acl");
  await writeFile(
    acl,
    `user default off\nuser admin on >${adminPassword} ~* +@all\nuser ${username} on >${password} ${rules}\n`,
    { mode: 0o600 },
  );
  const server = launchRedis(dir, path, acl);
  const admin = createClient({
    ...redisClientOptions,
    socket,
    username: "admin",
    password: adminPassword,
  });
  const client = createClient({
    ...redisClientOptions,
    socket,
    username,
    password,
  });
  const exited = once(server, "exit");
  async function stop() {
    if (client.isOpen) client.destroy();
    if (admin.isOpen) admin.destroy();
    if (server.kill()) await exited;
    await rm(dir, { recursive: true, force: true });
  }
  try {
    await waitForRedis(server, exited);
    await admin.connect();
    for (const command of ["MULTI", "EXEC"]) {
      expect(await admin.aclDryRun(username, [command])).toContain(
        "no permissions",
      );
    }
    await client.connect();
    // Fail before measuring if the module is absent or the app cannot use it.
    await client.ts.add("smoke", 1, 42);
    expect(await client.ts.revRange("smoke", "-", "+")).toEqual([
      { timestamp: 1, value: 42 },
    ]);
    await client.del("smoke");
    return { client, admin, stop, path, username, password };
  } catch (error) {
    await stop();
    throw error;
  }
}

let redis: Awaited<ReturnType<typeof startRedis>>;
export const privateRedis = () => redis;
export const appRedis = () => redis.client;
export const clearCaches = () => {
  resetProviders();
  return redis.admin.flushDb();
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
vi.mock("../../../../redis.server", async (original) => ({
  ...(await original<typeof import("../../../../redis.server")>()),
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
vi.mock(import("../../../valuation/cache.server"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    async getCachedRate(key: string, timestamp: number) {
      const sample = await actual.getCachedRate(key, timestamp);
      if (sample?.timestamp === timestamp) counters.quotes++;
      return sample;
    },
  };
});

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
    try {
      if (redis) {
        // Cache errors can be recoverable in the app. Any ACL denial must
        // still fail the benchmark, including inside a caught cache miss.
        expect(await redis.admin.aclLog()).toEqual([]);
        const stats = await redis.admin.info("commandstats");
        for (const line of stats
          .split("\n")
          .filter((line) => /^cmdstat_ts\./i.test(line)))
          expect(line).toMatch(/rejected_calls=0,failed_calls=0/);
        console.info(
          stats
            .split("\n")
            .filter((line) =>
              /^cmdstat_(hsetex|hmget|hget|getdel|ts\.|set:)/i.test(line),
            )
            .join("\n"),
        );
      }
    } finally {
      await redis?.stop();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
}
