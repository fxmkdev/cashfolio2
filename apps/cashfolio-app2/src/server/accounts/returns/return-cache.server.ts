import { isPerformanceCode } from "../../../shared/reporting/performance-diagnostic";
import { getRedisClient } from "../../../redis.server";
import { getAccountReturnCacheEntryKey } from "../../../shared/accounts/book-cache-keys";
import type {
  AccountReturnResult,
  AccountReturnDetails,
  AccountReturnScope,
  AccountReturnSummaries,
} from "../../../shared/accounts/account-returns";
import {
  createCacheFailureReporter,
  readValidatedMoneyCache,
} from "../../money-cache-read";
import {
  checkResourceBudget,
  createUserScopedSharedWork,
} from "../../resource-context.server";
import {
  PERIOD_CACHE_TTL_SECONDS,
  getPeriodCacheEnvOrThrowWhenRedisAvailable,
  getPeriodCacheGeneration,
  formatUtcDateKey,
} from "../../period/cache/period-cache.server";
import { createValuationLookupContext } from "../../valuation/lookup-context";
import { startOfUtcDay } from "../../../shared/date";

const MAX_BYTES = 512 * 1024;
const shared = createUserScopedSharedWork<AccountReturnSummaries>();
const reportRead = createCacheFailureReporter(
  "Failed to read account returns cache; continuing uncached.",
);
const reportWrite = createCacheFailureReporter(
  "Failed to write account returns cache; continuing uncached.",
);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const date = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const rate = (value: unknown) =>
  value === null ||
  (typeof value === "number" && Number.isFinite(value) && value >= -1);
export function isAccountReturnResult(
  value: unknown,
): value is AccountReturnResult {
  return (
    record(value) &&
    typeof value.applicable === "boolean" &&
    !("twr" in value) &&
    !("annualizedTwr" in value) &&
    [value.mwr, value.annualizedMwr].every(rate) &&
    (value.effectiveStartDate === null || date(value.effectiveStartDate)) &&
    (value.effectiveEndDate === null || date(value.effectiveEndDate)) &&
    Array.isArray(value.diagnostics) &&
    value.diagnostics.every(
      (item: unknown) =>
        record(item) &&
        !("metric" in item) &&
        isPerformanceCode(item.code) &&
        (item.date === undefined || date(item.date)),
    )
  );
}
export function isAccountReturnSummaries(
  value: unknown,
): value is AccountReturnSummaries {
  return (
    record(value) &&
    typeof value.referenceCurrency === "string" &&
    date(value.startDate) &&
    date(value.asOfDate) &&
    isAccountReturnResult(value.total) &&
    Array.isArray(value.rows) &&
    value.rows.every(
      (item: unknown) =>
        record(item) &&
        typeof item.id === "string" &&
        isAccountReturnResult(item),
    )
  );
}

export function isAccountReturnDetails(
  value: unknown,
): value is AccountReturnDetails {
  return (
    record(value) &&
    typeof value.name === "string" &&
    typeof value.referenceCurrency === "string" &&
    date(value.startDate) &&
    date(value.asOfDate) &&
    Array.isArray(value.valuations) &&
    value.valuations.every(
      (item: unknown) =>
        record(item) &&
        typeof item.id === "string" &&
        date(item.date) &&
        ["opening", "intermediate", "closing"].includes(String(item.kind)) &&
        !("factor" in item) &&
        (item.value === null ||
          (typeof item.value === "number" && Number.isFinite(item.value))),
    ) &&
    Array.isArray(value.cashFlows) &&
    value.cashFlows.every(
      (item: unknown) =>
        record(item) &&
        typeof item.id === "string" &&
        date(item.date) &&
        typeof item.amount === "number" &&
        Number.isFinite(item.amount) &&
        typeof item.description === "string" &&
        (item.transactionId === null || typeof item.transactionId === "string"),
    ) &&
    isAccountReturnResult(value)
  );
}

async function summaryCacheContext(scope: AccountReturnScope) {
  const asOfDate = formatUtcDateKey(startOfUtcDay(new Date()));
  const publication = formatUtcDateKey(
    createValuationLookupContext().latestFetchableDate,
  );
  const redis = await getRedisClient();
  if (!redis) return;
  const cacheEnv = getPeriodCacheEnvOrThrowWhenRedisAvailable();
  const generation = await getPeriodCacheGeneration({
    accountBookId: scope.accountBookId,
  });
  if (generation === null) return;
  const key = getAccountReturnCacheEntryKey({
    cacheEnv,
    accountBookId: scope.accountBookId,
    generation,
    asOfDate,
    latestFetchableDate: publication,
    scopeKey: `${scope.grouping}:${scope.accountState}`,
  });
  return { redis, generation, key, asOfDate, publication };
}
function readCachedSummary(
  cache: NonNullable<Awaited<ReturnType<typeof summaryCacheContext>>>,
) {
  return readValidatedMoneyCache({
    read: () => cache.redis.get(cache.key),
    maxBytes: MAX_BYTES,
    validate: (value: unknown): value is AccountReturnSummaries =>
      isAccountReturnSummaries(value) && value.asOfDate === cache.asOfDate,
    reportFailure: reportRead,
  });
}
/** A probe cannot join a cache-populating job or replace its loader on a miss. */
export async function getCachedAccountReturnSummaries(
  scope: AccountReturnScope,
) {
  const cache = await summaryCacheContext(scope);
  return cache ? readCachedSummary(cache) : undefined;
}

export async function getOrLoadAccountReturnSummaries(
  scope: AccountReturnScope,
  load: () => Promise<{
    data: AccountReturnSummaries;
    revision: string;
    cacheable: boolean;
    expiresAt?: number;
  }>,
): Promise<AccountReturnSummaries> {
  const cache = await summaryCacheContext(scope);
  if (!cache) return (await load()).data;
  const { redis, generation, key, asOfDate, publication } = cache;
  return shared(key, async () => {
    const cached = await readCachedSummary(cache);
    if (cached) return cached;
    const result = await load();
    if (
      !result.cacheable ||
      result.revision !== generation ||
      result.data.asOfDate !== asOfDate ||
      (await getPeriodCacheGeneration({
        accountBookId: scope.accountBookId,
      })) !== generation ||
      formatUtcDateKey(createValuationLookupContext().latestFetchableDate) !==
        publication
    )
      return result.data;
    try {
      const serialized = JSON.stringify(result.data);
      if (Buffer.byteLength(serialized, "utf8") <= MAX_BYTES) {
        checkResourceBudget();
        const ttl = Math.min(
          PERIOD_CACHE_TTL_SECONDS,
          Math.floor(
            ((result.expiresAt ??
              Date.now() + PERIOD_CACHE_TTL_SECONDS * 1000) -
              Date.now()) /
              1000,
          ),
        );
        if (ttl > 0) await redis.setEx(key, ttl, serialized);
      }
    } catch (error) {
      reportWrite(error);
    }
    return result.data;
  });
}
