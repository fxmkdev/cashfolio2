import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  cleanupHistory,
  ensureAuthorizedForAccountBookId,
  getPeriodHistory,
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
