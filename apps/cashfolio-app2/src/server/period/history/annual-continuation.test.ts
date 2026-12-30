import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanupHistory,
  ensureAuthorizedForAccountBookId,
  loadPeriodHistoryPoint,
  loadPeriodHistoryPointContext,
  resetHistory,
  revisionQuery,
} from "./period-history.test-support";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { consumeProviderAttempt } from "../../resource-context.server";
import { priceWork } from "../../valuation/history/scope.server";
import { isPending } from "../../valuation/history/continuation";
import { loadHistory } from "./history-request.server";
import { validateHistoryInput } from "./period-history-input";

const redis = vi.hoisted(() => ({ set: vi.fn(), getDel: vi.fn() }));
vi.mock("../../../redis.server", () => ({ getRedisClient: async () => redis }));

const data = {
  accountBookId: "book",
  annualReport: true,
  overviewRevision: "revision",
  granularity: "year",
  before: "2026",
  pageSize: 1,
};
beforeEach(() => {
  resetHistory();
  vi.stubEnv("PERIOD_BASE_CACHE_ENV", "annual-test");
  loadPeriodHistoryPointContext.mockResolvedValue({
    revision: "revision",
    referenceCurrency: "CHF",
    accountBookStartDate: new Date("2020-01-01"),
    holdingAccountsResolved: [],
    hasCashAccounts: true,
    netWorthScopes: [],
  });
  loadPeriodHistoryPoint.mockImplementationOnce(async () => {
    for (let i = 0; i < 249; i++) consumeProviderAttempt();
    const work = priceWork.getStore()!;
    for (const code of ["ABC", "XYZ"]) {
      await work.probe({
        date: new Date("2024-12-31"),
        series: { provider: "MARKETSTACK", key: code, code, currency: "USD" },
        single: async () => {
          consumeProviderAttempt();
          return 101.5;
        },
      });
    }
    throw new Error("Expected a pending step");
  });
});
afterEach(() => {
  cleanupHistory();
  vi.unstubAllEnvs();
});

async function pending() {
  let token: string | undefined;
  const response = await withUserResourceRequest("user-1", async () => {
    const result = await loadHistory(validateHistoryInput(data));
    if (isPending(result)) token = result.continuation;
  });
  expect(response.status).toBe(200);
  expect(token).toBeTruthy();
  return token!;
}

it.each(["during", "between"])(
  "signals Reload Report for edits %s annual steps",
  async (when) => {
    const token = when === "between" ? await pending() : undefined;
    if (!token)
      revisionQuery.mockResolvedValueOnce({ periodCacheRevision: "revision" });
    revisionQuery.mockResolvedValue({ periodCacheRevision: "edited" });
    const response = await withUserResourceRequest("user-1", async () => {
      await loadHistory(validateHistoryInput(data), token);
    });
    expect(response.status).toBe(409);
    expect(response.headers.get("X-Cashfolio-Resource-Limit")).toBe(
      "history_revision_changed",
    );
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledTimes(
      token ? 2 : 1,
    );
    expect(loadPeriodHistoryPoint).toHaveBeenCalledOnce();
    expect(redis.getDel).not.toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledTimes(token ? 1 : 0);
  },
);

it("keeps Retry for storage failures with the same overview revision", async () => {
  const token = await pending();
  redis.getDel.mockRejectedValueOnce(new Error("Storage unavailable"));
  await expect(
    withUserResourceRequest("user-1", async () => {
      await loadHistory(validateHistoryInput(data), token);
    }),
  ).rejects.toThrow("Storage unavailable");
  expect(loadPeriodHistoryPoint).toHaveBeenCalledOnce();
});
