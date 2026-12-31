import { calls, mode } from "./http";
import { isPending } from "../../../valuation/history/continuation";
import { expect } from "vitest";
import { RESOURCE_LIMITS } from "../../../../shared/resources/resource-limits";
import { withUserResourceRequest } from "../../../test-support/resource-request";
import { resourceStorage } from "../../../resource-scope.server";
import { clearCaches, counters, peak, transport } from "./environment";
import type { Expected } from "./fixtures";

const baseLimit = 2 * 1024 * 1024;
type Reader =
  | "overview"
  | "annual"
  | "scoped"
  | "ledger"
  | "gain"
  | "transactions"
  | "fund";
type Case = Pick<Expected, "profile" | "period"> & {
  reader: Reader;
  page?: number;
};
type Phase = "cold" | "repeat" | "metrics" | "page";

async function request<T>(read: () => Promise<T>) {
  Object.assign(calls, { ranges: 0, pages: 0, restrictions: 0, singles: 0 });
  Object.assign(counters, {
    sql: 0,
    quotes: 0,
    hits: 0,
    baseHits: 0,
    bases: [],
  });
  let attempts = 0;
  let data: T | undefined;
  Atomics.store(peak, 0, Math.ceil(process.memoryUsage.rss() / 1024));
  const start = performance.now();
  try {
    const response = await withUserResourceRequest("benchmark", async () => {
      const context = resourceStorage.getStore()!;
      try {
        data = await read();
      } finally {
        attempts = context.attempts.size;
      }
    });
    const ms = Number((performance.now() - start).toFixed(2));
    const bytes = Buffer.byteLength(
      response.ok ? JSON.stringify(data) : await response.text(),
    );
    const rssKiB = Math.max(
      Atomics.load(peak, 0),
      Math.ceil(process.memoryUsage.rss() / 1024),
    );
    const { sql, quotes, hits, baseHits, bases } = counters;
    const baseBytes = Math.max(
      0,
      ...bases.map((base) => Buffer.byteLength(JSON.stringify(base))),
    );
    return {
      data,
      stats: {
        mode,
        ...calls,
        status: response.status,
        ms,
        sql,
        attempts,
        bytes,
        rssKiB,
        baseBytes,
        baseHits,
        hits,
        quotes,
      },
    };
  } finally {
    counters.bases = [];
  }
}

async function measure<T>(
  id: Case,
  phase: Phase,
  read: () => Promise<T>,
  check: (data: T) => void,
) {
  const steps: Awaited<ReturnType<typeof request>>["stats"][] = [];
  const started = performance.now();
  transport.invoke = async (step) => {
    const { data, stats } = await request(step);
    steps.push(stats);
    const label = {
      ...id,
      phase,
      step: steps.length,
      pending: isPending(data),
      ...stats,
    };
    console.info("BENCH " + JSON.stringify(label));
    expect(stats.sql).toBeGreaterThan(0);
    expect(stats.attempts).toBe(
      stats.ranges + stats.pages + stats.singles + stats.restrictions,
    );
    expect(stats.attempts).toBeLessThanOrEqual(
      RESOURCE_LIMITS.providerAttempts,
    );
    expect(stats.ms, JSON.stringify(label)).toBeLessThan(
      RESOURCE_LIMITS.readMs,
    );
    expect(stats.status, JSON.stringify(label)).toBe(200);
    return data;
  };
  const data = await read();
  const attempts = steps.reduce((n, s) => n + s.attempts, 0);
  console.info(
    "TOTAL " +
      JSON.stringify({
        ...id,
        mode,
        phase,
        requests: steps.length,
        attempts,
        ms: +(performance.now() - started).toFixed(2),
      }),
  );
  check(data);
  return {
    ...steps[0],
    attempts,
    // Only the first request starts cold. Continuations can reuse years
    // completed in earlier steps. A warm read spans all History pages.
    hits:
      phase === "cold"
        ? steps[0].hits
        : steps.reduce((sum, s) => sum + s.hits, 0),
    baseBytes: Math.max(...steps.map((step) => step.baseBytes)),
  };
}

export async function compare<T>(
  e: Expected,
  reader: Reader,
  read: () => Promise<T>,
  check: (data: T) => void,
  page?: number,
) {
  const id = { profile: e.profile, period: e.period, reader, page };
  if (page) {
    await measure(id, "page", read, check);
    return;
  }
  await clearCaches();
  const cold = await measure(id, "cold", read, check);
  expect(cold.baseHits + cold.hits).toBe(0);
  if (reader !== "ledger") expect(cold.attempts).toBeGreaterThan(0);
  const repeat = await measure(id, "repeat", read, check);
  expect(repeat.attempts).toBe(0);
  if (reader === "annual" || reader === "scoped") {
    if (e.profile === "oversized")
      expect(cold.baseBytes).toBeGreaterThan(baseLimit);
    if (repeat.hits < e.years) {
      const warm = await measure(id, "metrics", read, check);
      expect(warm.attempts).toBe(0);
      expect(warm.baseBytes + warm.baseHits).toBe(0);
      expect(warm.hits).toBe(e.years);
    }
  } else if (reader !== "ledger" && reader !== "transactions") {
    if (e.profile === "oversized")
      expect(cold.baseBytes).toBeGreaterThan(baseLimit);
    if (cold.baseBytes > baseLimit) {
      expect(repeat.baseHits).toBe(0);
      expect(repeat.baseBytes).toBe(cold.baseBytes);
    } else {
      expect(repeat.baseHits).toBe(1);
      expect(repeat.baseBytes).toBe(0);
    }
  }
}
