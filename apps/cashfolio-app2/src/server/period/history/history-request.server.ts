import { addUtcDays, startOfUtcDay } from "../../../shared/date";
import { fromUtcPlainDate } from "../../../shared/temporal-adapters";
import { Temporal } from "../../../shared/temporal";
import {
  lifetimePin,
  parseLifetimePeriod,
  resolveLifetimeRange,
} from "../../../shared/reporting/lifetime-period";
import { runPriceRead } from "../../valuation/history/work.server";
import { ensureAuthorizedForAccountBookId } from "../../../account-books/functions.server";
import { prisma } from "../../../prisma.server";
import { readBookRevision } from "../../book-cache/revision.server";
import { normalizeGainLossScope } from "../../../shared/reporting/history-scope";
import {
  checkResourceBudget,
  startReadBudget,
} from "../../resource-context.server";
import { historyRevisionChanged } from "./history-revision.server";
import { createValuationLookupContext } from "../../valuation/lookup-context";
import {
  recordHistoryTiming,
  timeHistoryOperation,
  withHistoryDiagnostics,
} from "../../history-performance.server";
import { getHistoryWindow } from "./history-window";
import { comparisonRange } from "../../../shared/reporting/comparison-calendar";
import { comparisonPeriods } from "../../../shared/reporting/comparison-periods";
import { yearlyComparisons } from "../../../shared/reporting/yearly-comparisons";
import { toUtcPlainDate } from "../../../shared/temporal-adapters";
import { resolvePeriodSelection } from "../period-selection";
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

export async function readHistoryIdentity(accountBookId: string) {
  const { userId } = await ensureAuthorizedForAccountBookId(accountBookId);
  startReadBudget();
  const current = await readBookRevision(prisma, accountBookId);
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
  const current = await timeHistoryOperation("revision", () =>
    readBookRevision(prisma, book),
  );
  const end = calendar(new Date());
  if (
    current !== expected ||
    end.utcDay !== dates.utcDay ||
    end.publication !== dates.publication
  )
    historyRevisionChanged();
}

async function reportBatch(stats: Record<string, unknown>) {
  if (__E2E_BUILD__ && process.env.HISTORY_BENCHMARK === "1") {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("X-History-Benchmark", JSON.stringify(stats));
  }
  if (process.env.HISTORY_PERF_LOG === "1")
    console.info("History batch performance", stats);
}

function requestWindow(data: HistoryInput, minDate: Date, now: Date) {
  if (data.lifetimePeriod) {
    const pin = parseLifetimePeriod(data.lifetimePeriod)!;
    const { from, year } = resolveLifetimeRange(pin, now, minDate);
    const monthly = data.granularity === "month";
    const lastMonth = Temporal.PlainDate.from(pin.to).with({ day: 1 });
    if (!data.before || data.before <= pin.from.slice(0, monthly ? 7 : 4))
      throw new Error("Invalid lifetime History cursor.");
    // The exclusive cursor can fall in next year for the current partial year.
    const window = getHistoryWindow({
      ...data,
      minDate: from,
      maxDate: monthly
        ? fromUtcPlainDate(lastMonth.add({ months: 1 }))
        : new Date(`${String(year + 1).padStart(4, "0")}-01-01`),
    });
    const values = window.values.map((value) => {
      const first = value + (monthly ? "-01" : "-01-01");
      const last = monthly
        ? Temporal.PlainDate.from(first)
            .add({ months: 1 })
            .subtract({ days: 1 })
            .toString()
        : value + "-12-31";
      // The standalone Year parser only accepts years from 1000.
      if (value >= "1000" && first >= pin.from && last <= pin.to) return value;
      // Reuse the exact-date base and metric keys for clipped edge years.
      return lifetimePin(
        pin.lifetime,
        first < pin.from ? pin.from : first,
        last > pin.to ? pin.to : last,
      );
    });
    return { ...window, values, cutoffs: undefined };
  }
  if (!data.comparisonPeriod) {
    // A cursor is exclusive and may name today's month or year. With no
    // cursor, only include units containing at least one closed book day.
    const maxDate = data.before ? now : addUtcDays(startOfUtcDay(now), -1);
    if (!data.before && minDate > maxDate)
      return { values: [], nextBefore: undefined, cutoffs: undefined };
    return {
      ...getHistoryWindow({ ...data, minDate, maxDate }),
      cutoffs: undefined,
    };
  }

  const selected = resolvePeriodSelection({
    periodValue: data.comparisonPeriod,
    firstBookingDate: minDate,
    now,
  });
  const end = toUtcPlainDate(selected.to);
  const windows =
    data.contextYearOffset !== undefined
      ? yearlyComparisons(
          end.toString(),
          selected.granularity === "rolling",
          minDate.toISOString(),
          data.contextYearOffset,
          data.pageSize,
        )
      : comparisonPeriods(
          end.toString(),
          selected.granularity,
          minDate.toISOString(),
          data.pageSize,
          comparisonRange(selected.multiYear, selected.from.toISOString()),
          data.comparisonMode,
        );
  const partial =
    selected.granularity === "month"
      ? end.day !== end.daysInMonth
      : selected.granularity === "year" &&
        !(end.month === 12 && end.day === 31);
  return {
    values: windows.map((w) => w.periodValue),
    nextBefore: undefined,
    cutoffs: partial ? windows.map((w) => new Date(w.to)) : undefined,
  };
}

async function readBatch(
  data: HistoryInput,
  checkOverview: (revision: string) => void,
) {
  const now = new Date();
  const dates = calendar(now);
  const context = await timeHistoryOperation("context", () =>
    loadPeriodHistoryPointContext({ accountBookId: data.accountBookId }),
  );
  checkOverview(context.revision);
  normalizeScope(data, context);
  const window = requestWindow(data, context.accountBookStartDate, now);
  const loaded = await loadHistoryBatchPoints({
    data,
    context,
    periodValues: window.values,
    cutoffs: window.cutoffs,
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

  return {
    response,
    dates,
    revision: context.revision,
    loaded,
    points: window.values.length,
  };
}

export function loadHistory(data: HistoryInput, continuation?: string) {
  return withHistoryDiagnostics(async (diagnostics) => {
    const started = performance.now();
    const { userId } = await timeHistoryOperation("authorization", () =>
      ensureAuthorizedForAccountBookId(data.accountBookId),
    );
    startReadBudget();
    function checkOverview(revision: string) {
      if (data.annualReport && data.overviewRevision !== revision)
        historyRevisionChanged();
    }
    return runPriceRead(
      "annual",
      data,
      continuation,
      async () => {
        const { response, dates, revision, loaded, points } = await readBatch(
          data,
          checkOverview,
        );
        if (diagnostics) {
          const { valuation, assembly } = diagnostics.operations;
          const stats = {
            granularity: data.granularity,
            points,
            batchMs: performance.now() - started,
            calculationMs: (valuation?.ms ?? 0) + (assembly?.ms ?? 0),
            ...loaded.stats,
            ...diagnostics,
          };
          await reportBatch(stats);
        }
        return {
          ...response,
          freshness: {
            userId,
            revision,
            ...dates,
            validUntil: loaded.validUntil,
          },
        };
      },
      checkOverview,
    );
  });
}
