import { PeriodRevisionChanged } from "../base-data/period-common-inputs.server";
import { ensureAuthorizedForAccountBookId } from "../../../account-books/functions.server";
import { prisma } from "../../../prisma.server";
import { normalizeGainLossScope } from "../../../shared/reporting/history-scope";
import {
  checkResourceBudget,
  failResourceRequest,
  startReadBudget,
} from "../../resource-context.server";
import { ResourceLimitError } from "../../resource-error";
import { createValuationLookupContext } from "../../valuation/lookup-context";
import {
  recordHistoryTiming,
  timeHistoryOperation,
  withHistoryDiagnostics,
} from "../../history-performance.server";
import { getHistoryWindow } from "./history-window";
import {
  getHistoryMetricScopeFilter,
  loadHistoryBatchPoints,
} from "./period-history-batch.server";
import { buildHistoryBatchResponse } from "./period-history-batch-response";
import type { HistoryInput } from "./period-history-input";
import { loadPeriodHistoryPointContext } from "./period-history-point.server";

function calendar(now: Date) {
  return {
    utcDay: now.toISOString().slice(0, 10),
    publication: createValuationLookupContext(now)
      .latestFetchableDate.toISOString()
      .slice(0, 10),
  };
}

async function revision(accountBookId: string) {
  const book = await prisma.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: { periodCacheRevision: true },
  });
  return book.periodCacheRevision;
}

export async function readHistoryIdentity(accountBookId: string) {
  const { userId } = await ensureAuthorizedForAccountBookId(accountBookId);
  startReadBudget();
  const current = await revision(accountBookId);
  checkResourceBudget();
  const now = new Date();
  if (__E2E_BUILD__ && process.env.HISTORY_BENCHMARK === "1") {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("X-History-Validation", "1");
  }
  return { userId, revision: current, ...calendar(now), now: now.getTime() };
}

function normalizeScope(
  data: HistoryInput,
  context: Awaited<ReturnType<typeof loadPeriodHistoryPointContext>>,
) {
  data.gainLossScope = normalizeGainLossScope(
    data.gainLossScope,
    context.gainLossAccountScopes ?? [],
  );
  if (
    context.assetClassScopes &&
    data.gainLossScope.startsWith("asset-class:") &&
    !context.assetClassScopes.some(
      (option) => option.value === data.gainLossScope,
    )
  )
    data.gainLossScope = "total";
}

async function verifyCurrent(
  book: string,
  expected: string,
  dates: ReturnType<typeof calendar>,
) {
  checkResourceBudget();
  const current = await timeHistoryOperation("revision", () => revision(book));
  const end = calendar(new Date());
  if (
    current !== expected ||
    end.utcDay !== dates.utcDay ||
    end.publication !== dates.publication
  )
    throw new PeriodRevisionChanged();
}

function handleHistoryError(error: unknown): never {
  if (error instanceof PeriodRevisionChanged)
    failResourceRequest(
      new ResourceLimitError(
        "This account book changed. Reload History and try again.",
        409,
        0,
        "history_revision_changed",
      ),
    );
  throw error;
}

async function reportBatch(stats: Record<string, unknown>) {
  if (__E2E_BUILD__ && process.env.HISTORY_BENCHMARK === "1") {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("X-History-Benchmark", JSON.stringify(stats));
  }
  if (process.env.HISTORY_PERF_LOG === "1")
    console.info("History batch performance", stats);
}

export function loadHistory(data: HistoryInput) {
  return withHistoryDiagnostics(async (diagnostics) => {
    const started = performance.now();
    const { userId } = await timeHistoryOperation("authorization", () =>
      ensureAuthorizedForAccountBookId(data.accountBookId),
    );
    startReadBudget();
    const now = new Date();
    const dates = calendar(now);
    const context = await timeHistoryOperation("context", () =>
      loadPeriodHistoryPointContext({ accountBookId: data.accountBookId }),
    );
    normalizeScope(data, context);
    const window = getHistoryWindow({
      granularity: data.granularity,
      minDate: context.accountBookStartDate,
      maxDate: now,
      before: data.before,
      pageSize: data.pageSize,
    });
    const loaded = await loadHistoryBatchPoints({
      data,
      context,
      periodValues: window.values,
      nextBefore: window.nextBefore,
      activeMetricScopeFilter: getHistoryMetricScopeFilter(data),
    });
    const mapping = performance.now();
    const response = buildHistoryBatchResponse({
      data,
      context,
      ...loaded,
      nextBefore: window.nextBefore,
    });
    recordHistoryTiming("responseMapping", mapping);
    await verifyCurrent(data.accountBookId, context.revision, dates);
    if (diagnostics) {
      const stats = {
        granularity: data.granularity,
        points: window.values.length,
        batchMs: performance.now() - started,
        ...loaded.stats,
        ...diagnostics,
      };
      await reportBatch(stats);
    }
    return {
      ...response,
      freshness: {
        userId,
        revision: context.revision,
        ...dates,
        validUntil: loaded.validUntil,
      },
    };
  }).catch(handleHistoryError);
}
