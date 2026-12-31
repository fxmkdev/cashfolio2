import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { deferred } from "../../test-support/deferred";
import {
  cleanupHistory,
  ensureAuthorizedForAccountBookId,
  getPeriodHistory,
  getOrLoadHistoryBaseData,
  loadPeriodHistoryPointContext,
  missingPeriods,
  validateHistoryVisit,
  loadHistoryOpeningBalancePoint,
  loadPeriodHistoryPoint,
  resetHistory,
  revisionQuery,
  withResourceRequest,
} from "./period-history.test-support";

describe("getPeriodHistory", () => {
  test("validates the authenticated user, book and publication without loading any point", async () => {
    const data = { accountBookId: "book-1" };
    vi.setSystemTime(new Date("2026-03-18T00:04:59Z"));
    expect(await validateHistoryVisit({ data })).toEqual({
      userId: "user-1",
      revision: "revision",
      utcDay: "2026-03-18",
      publication: "2026-03-16",
      now: Date.now(),
    });
    vi.setSystemTime(new Date("2026-03-18T00:05:00Z"));
    expect(await validateHistoryVisit({ data })).toMatchObject({
      publication: "2026-03-17",
    });
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
    expect(loadHistoryOpeningBalancePoint).not.toHaveBeenCalled();
  });

  test.each(["", "   ", "x".repeat(129)])(
    "rejects invalid book IDs before authorization (case %#)",
    async (accountBookId) => {
      await expect(
        validateHistoryVisit({ data: { accountBookId } }),
      ).rejects.toThrow();
      expect(ensureAuthorizedForAccountBookId).not.toHaveBeenCalled();
      expect(revisionQuery).not.toHaveBeenCalled();
    },
  );

  test("authorizes before reading the revision", async () => {
    ensureAuthorizedForAccountBookId.mockRejectedValueOnce(new Error("denied"));
    await expect(
      validateHistoryVisit({ data: { accountBookId: "book-1" } }),
    ).rejects.toThrow("denied");
    expect(revisionQuery).not.toHaveBeenCalled();
  });

  test("prevents reuse when an opening valuation is temporary", async () => {
    loadHistoryOpeningBalancePoint.mockImplementationOnce(
      ({ onUncacheable }) => {
        onUncacheable();
        return {
          date: "2026-01-04",
          label: "Opening Balance",
          assets: 0,
          liabilities: 0,
          netWorth: 0,
        };
      },
    );
    const response = await getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "month" },
    });
    expect(response.freshness?.validUntil).toBe(0);
  });

  test("logs timings without including book, user or monetary data", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("HISTORY_PERF_LOG", "1");
    try {
      await getPeriodHistory({
        data: { accountBookId: "secret-book", granularity: "month" },
      });
      expect(log).toHaveBeenCalledWith(
        "History batch performance",
        expect.objectContaining({
          points: 3,
          operations: expect.objectContaining({
            authorization: expect.objectContaining({ count: 1 }),
            openingBalance: expect.objectContaining({ count: 1 }),
          }),
        }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toMatch(
        /secret-book|user-1|netWorth|CHF/,
      );
    } finally {
      vi.unstubAllEnvs();
      log.mockRestore();
    }
  });

  test("preserves structured revision conflicts when RPC handles the thrown error", async () => {
    revisionQuery.mockResolvedValue({ periodCacheRevision: "changed" });
    const response = await withResourceRequest(
      new AbortController().signal,
      async () => {
        try {
          await getPeriodHistory({
            data: { accountBookId: "book-1", granularity: "month" },
          });
          return new Response("History loaded");
        } catch {
          // Start catches handler errors before returning its RPC response.
          return new Response("Serialized RPC error", { status: 500 });
        }
      },
    );
    expect(response.status).toBe(409);
    expect(response.headers.get("X-Cashfolio-Resource-Limit")).toBe(
      "history_revision_changed",
    );
    expect(response.headers.get("Retry-After")).toBe("0");
    expect(await response.text()).toContain("account book changed");
  });

  test("paginates smaller windows and calculates opening balances only at the beginning", async () => {
    const newest = await getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "month", pageSize: 1 },
    });
    expect(newest.points.map((point) => point.periodValue)).toEqual([
      "2026-03",
    ]);
    expect(newest.nextBefore).toBe("2026-03");
    expect(newest.openingBalancePoint).toBeNull();
    expect(loadHistoryOpeningBalancePoint).not.toHaveBeenCalled();
    const oldest = await getPeriodHistory({
      data: {
        accountBookId: "book-1",
        granularity: "month",
        pageSize: 2,
        before: newest.nextBefore,
      },
    });
    expect(oldest.points.map((point) => point.periodValue)).toEqual([
      "2026-01",
      "2026-02",
    ]);
    expect(oldest.nextBefore).toBeUndefined();
    expect(oldest.openingBalancePoint).not.toBeNull();
    expect(loadHistoryOpeningBalancePoint).toHaveBeenCalledOnce();
  });

  test.each([
    ["month", "2026-03-01", ["2026-01", "2026-02"], "2026-02-28", 14],
    ["year", "2027-01-01", ["2026"], "2026-12-31", 11],
  ] as const)(
    "keeps the prior %s close and the opening balance on day one",
    async (granularity, today, periods, close, netWorth) => {
      vi.setSystemTime(new Date(today));
      const data = { accountBookId: "book-1", granularity };
      const result = await getPeriodHistory({ data });
      expect(result.points.map((point) => point.periodValue)).toEqual(periods);
      expect(result.points.at(-1)).toMatchObject({
        periodEndDate: new Date(close).toISOString(),
        netWorth,
      });
      expect(result.openingBalancePoint).toMatchObject({
        date: "2026-01-04T00:00:00.000Z",
        netWorth: 110,
      });
      const before = today.slice(0, granularity === "month" ? 7 : 4);
      expect(
        (await getPeriodHistory({ data: { ...data, before } })).points,
      ).toEqual(result.points);
    },
  );

  test("keeps only the opening balance on the book's opening day", async () => {
    vi.setSystemTime(new Date("2026-01-05T23:59:00Z"));
    const result = await getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "month" },
    });
    expect(result.points).toEqual([]);
    expect(result.openingBalancePoint?.netWorth).toBe(110);
    expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
  });

  test("batches only cold monthly windows and preserves the point order", async () => {
    vi.setSystemTime(new Date("2026-10-15T00:00:00Z"));
    const months = Array.from(
      { length: 10 },
      (_, i) => "2026-" + String(i + 1).padStart(2, "0"),
    );
    for (const period of months)
      if (period !== "2026-05") missingPeriods.add(period);
    const result = await getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "month" },
    });
    expect(
      getOrLoadHistoryBaseData.mock.calls.map(([args]) => args.periods),
    ).toEqual([months.slice(0, 4), months.slice(8)]);
    expect(result.points.map((point) => point.periodValue)).toEqual(months);
  });

  test("starts scattered monthly misses concurrently and preserves point order", async () => {
    vi.setSystemTime(new Date("2026-12-15T00:00:00Z"));
    const months = Array.from(
      { length: 12 },
      (_, i) => "2026-" + String(i + 1).padStart(2, "0"),
    );
    const misses = ["2026-01", "2026-05", "2026-09"];
    for (const period of misses) missingPeriods.add(period);

    const firstMiss = deferred();
    const release = deferred();
    const started: string[] = [];
    const loadPoint = loadPeriodHistoryPoint.getMockImplementation()!;
    loadPeriodHistoryPoint.mockImplementation(async (input) => {
      if (missingPeriods.has(input.period)) {
        started.push(input.period);
        firstMiss.resolve();
        await release.promise;
      }
      return loadPoint(input);
    });
    const pending = getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "month" },
    });
    await firstMiss.promise;
    // Drain the immediate hits while all three independent misses stay pending.
    await vi.advanceTimersByTimeAsync(0);
    const beforeRelease = [...started];
    release.resolve();
    const result = await pending;
    expect(beforeRelease).toEqual(misses);
    expect(getOrLoadHistoryBaseData).not.toHaveBeenCalled();
    expect(result.points.map((point) => point.periodValue)).toEqual(months);
  });

  test("keeps independent yearly reads even for a fully cold window", async () => {
    loadPeriodHistoryPointContext.mockResolvedValueOnce({
      ...(await loadPeriodHistoryPointContext()),
      accountBookStartDate: new Date("2023-01-01"),
    });
    for (const year of ["2023", "2024", "2025", "2026"])
      missingPeriods.add(year);
    await getPeriodHistory({
      data: { accountBookId: "book-1", granularity: "year" },
    });
    expect(loadPeriodHistoryPoint).toHaveBeenCalledTimes(4);
    expect(getOrLoadHistoryBaseData).not.toHaveBeenCalled();
  });

  test("rejects invalid page sizes before authorization or loading", async () => {
    await expect(
      getPeriodHistory({
        data: { accountBookId: "book-1", granularity: "year", pageSize: 101 },
      }),
    ).rejects.toThrow("window size");
    expect(ensureAuthorizedForAccountBookId).not.toHaveBeenCalled();
    expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
  });
  beforeEach(resetHistory);
  afterEach(cleanupHistory);

  test("rejects unsupported granularity", async () => {
    await expect(
      getPeriodHistory({
        data: {
          accountBookId: "book-1",
          granularity: "quarter",
        },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
