import Decimal from "decimal.js";
import type { Response } from "@playwright/test";
import type {
  PeriodHistoryGranularity,
  PeriodHistoryResponse,
} from "../../src/server/period-history";
import type { HistoryMetricsBatchStats } from "../../src/server/period/cache/period-history-metrics-cache.server";
import { expect, type Page } from "../support/fixtures";
import { toUtcPlainDate } from "../../src/shared/temporal-adapters";
import { today, type Household } from "./household";

export type Mode = PeriodHistoryGranularity;
export type Scenario = "cold" | "warm" | "return" | "post-edit";
type Batch = HistoryMetricsBatchStats & {
  points: number;
  batchMs: number;
  calculationMs: number;
  operations: Record<string, { count: number; ms: number }>;
  sources: Record<string, number>;
};
type Publication = {
  count: number;
  complete: boolean;
  opening: PeriodHistoryResponse["openingBalancePoint"] | null;
  revision: string;
  latestNetWorth: number;
};

function historyUrl(book: Household, mode: Mode) {
  return `/${book.id}/history?mode=${mode}`;
}

function allButton(page: Page) {
  return page.getByRole("button", { name: "All", exact: true });
}

async function waitForMark(page: Page, name: string) {
  await page.waitForFunction(
    (mark) =>
      performance.getEntriesByName(mark).length > 0 ||
      document.body.innerText.includes("Retry History"),
    name,
    { timeout: 180_000, polling: 100 },
  );
  await expect(page.getByRole("button", { name: "Retry History" })).toHaveCount(
    0,
  );
}

async function verifyDefaultRange(page: Page, mode: Mode) {
  const range = await page.evaluate(() => {
    const [mark] = performance.getEntriesByName("history:chart");
    const { start, end } = (mark as PerformanceMark).detail;
    return [start.value, end.value].map((value) =>
      new Date(value).toISOString().slice(0, 10),
    );
  });
  const date = toUtcPlainDate(today);
  const end = date.with({ month: mode === "year" ? 1 : date.month, day: 1 });
  const start = end.subtract({ years: mode === "year" ? 5 : 1 });
  expect(range).toEqual([start.toString(), end.toString()]);
}

export async function verifyBackfill(page: Page, book: Household, mode: Mode) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  const start = performance.now();
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().url().includes("granularity")) {
      requests++;
      console.log(
        `Untimed ${mode} probe, request ${requests} at ${Math.round(performance.now() - start)} ms`,
      );
      if (requests === 3) await gate;
    }
    await route.continue();
  });
  try {
    await page.goto(historyUrl(book, mode));
    await waitForMark(page, "history:chart");
    await expect.poll(() => requests).toBe(3);
    await expect(
      page.locator(".ag-charts-wrapper canvas").first(),
    ).toBeVisible();
    await expect(page.getByText("Loading earlier history…")).toBeVisible();
    await expect(allButton(page)).toBeDisabled();
    await verifyDefaultRange(page, mode);
    expect(
      await page.evaluate(
        () => performance.getEntriesByName("history:complete").length,
      ),
    ).toBe(0);
    release();
    await waitForMark(page, "history:complete");
    await expect(allButton(page)).toBeEnabled();
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
}

async function readMarks(page: Page) {
  await waitForMark(page, "history:complete");
  return page.evaluate(() => {
    const publications = performance
      .getEntriesByName("history:snapshot")
      .map((entry) => (entry as PerformanceMark).detail as Publication);
    const start =
      performance.getEntriesByName("history:return")[0]?.startTime ?? 0;
    const mark = (name: string) =>
      performance.getEntriesByName("history:" + name)[0]!.startTime - start;
    return {
      publications,
      routeMs: mark("route"),
      requestMs: mark("request"),
      responseMs: mark("response"),
      firstChartMs: mark("chart"),
      completeMs: mark("complete"),
    };
  });
}

function verifyPublications(
  publications: Publication[],
  book: Household,
  mode: Mode,
  revision: string,
  reused: boolean,
) {
  const total = mode === "month" ? book.months : book.years;
  const initial = reused ? total : Math.min(total, mode === "month" ? 24 : 10);
  expect(publications[0]?.count).toBe(initial);
  for (const snapshot of publications) {
    expect(snapshot.revision).toBe(revision);
    expect(snapshot.complete).toBe(snapshot.count === total);
    if (!snapshot.complete) expect(snapshot.opening).toBeNull();
  }
  const last = publications.at(-1)!;
  expect(last.count).toBe(total);
  expect(last.opening).toMatchObject(book.opening);
  expect(Number.isFinite(last.latestNetWorth)).toBe(true);
  return { initial, total, latestNetWorth: last.latestNetWorth };
}

function readBatches(
  responses: Response[],
  total: number,
  scenario: Scenario,
  mode: Mode,
) {
  // The edit is dated yesterday. On a UTC boundary it affects two points.
  const day = toUtcPlainDate(today);
  const crossedBoundary =
    mode === "month" ? day.day === 1 : day.dayOfYear === 1;
  const editedPoints = crossedBoundary ? 2 : 1;
  const batches = responses.map((response, index) => {
    expect(response.status()).toBe(200);
    const header = response.headers()["x-history-benchmark"];
    expect(header, "Missing History cache statistics").toBeTruthy();
    const batch: Batch = JSON.parse(header);
    expect(batch.batchMs).toBeGreaterThan(0);
    expect(batch.operations.authorization?.count).toBe(1);
    expect(
      batch.operations["db.AccountBook.findUniqueOrThrow"]?.count,
    ).toBeGreaterThanOrEqual(2);
    expect(batch.cacheReadMs).toBeGreaterThanOrEqual(0);
    expect(batch.points).toBeGreaterThan(0);
    expect(batch.uncacheablePoints).toBe(0);
    const misses =
      scenario === "cold"
        ? batch.points
        : scenario === "post-edit" && index === 0
          ? editedPoints
          : 0;
    expect(batch.hits).toBe(batch.points - misses);
    expect(batch.misses).toBe(misses);
    expect(batch.calculationMs).toBe(
      (batch.operations.valuation?.ms ?? 0) +
        (batch.operations.assembly?.ms ?? 0),
    );
    if (!misses) expect(batch.calculationMs).toBe(0);
    else expect(batch.calculationMs).toBeGreaterThan(0);
    return batch;
  });
  expect(batches.reduce((count, batch) => count + batch.points, 0)).toBe(total);
  return batches;
}

async function leaveHistory(page: Page) {
  await page.getByRole("link", { name: "Transactions", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Transactions" }),
  ).toBeVisible();
  await page.evaluate(() => {
    performance.clearMarks("history:complete");
    performance.clearMarks("history:return");
    performance.mark("history:return");
  });
}

export async function verifyEditedReturn(
  page: Page,
  edit: () => Promise<string>,
) {
  const before = (await readMarks(page)).publications.at(-1)!;
  await leaveHistory(page);
  const revision = await edit();
  await page.goBack();
  const { publications } = await readMarks(page);
  expect(publications.length).toBeGreaterThan(0);
  for (const snapshot of publications) expect(snapshot.revision).toBe(revision);
  expect(publications.at(-1)!.latestNetWorth).toBe(
    new Decimal(before.latestNetWorth).minus(1).toNumber(),
  );
}

async function verifyCompletedChart(page: Page, book: Household, mode: Mode) {
  await expect(page.getByText("Loading earlier history…")).toHaveCount(0);
  await expect(page.locator(".ag-charts-wrapper canvas").first()).toBeVisible();
  const all = allButton(page);
  await expect(all).toBeEnabled();
  const defaultRange = mode === "month" ? "1Y" : book.years < 5 ? "All" : "5Y";
  await expect(
    page.getByRole("button", { name: defaultRange, exact: true }),
  ).toHaveClass(/ag-charts-toolbar__button--active/);
  await all.click();
  await expect(all).toHaveClass(/ag-charts-toolbar__button--active/);
}

export async function measure(
  page: Page,
  book: Household,
  mode: Mode,
  scenario: Scenario,
  revision: string,
) {
  const reused = scenario === "return";
  if (reused) await leaveHistory(page);
  let validations = 0;
  const responses: Response[] = [];
  const collect = (response: Response) => {
    if (response.headers()["x-history-validation"]) validations++;
    if (
      response.url().includes("/_serverFn/") &&
      response.url().includes("granularity")
    )
      responses.push(response);
  };
  page.on("response", collect);
  try {
    if (reused) await page.goBack();
    else await page.goto(historyUrl(book, mode));
    const { publications, ...times } = await readMarks(page);
    expect(times.routeMs).toBeGreaterThan(0);
    expect(times.requestMs).toBeGreaterThanOrEqual(times.routeMs);
    expect(times.responseMs).toBeGreaterThanOrEqual(times.requestMs);
    expect(times.firstChartMs).toBeGreaterThanOrEqual(times.responseMs);
    expect(times.completeMs).toBeGreaterThanOrEqual(times.firstChartMs);
    expect(validations).toBe(reused ? 1 : 0);
    const { initial, total, latestNetWorth } = verifyPublications(
      publications,
      book,
      mode,
      revision,
      reused,
    );
    const batches = readBatches(responses, reused ? 0 : total, scenario, mode);
    await verifyCompletedChart(page, book, mode);
    return {
      latestNetWorth,
      sample: {
        years: book.years,
        mode,
        scenario,
        initial,
        total,
        ...times,
        validations,
        batches,
      },
    };
  } finally {
    page.off("response", collect);
  }
}
export type Sample = Awaited<ReturnType<typeof measure>>["sample"];
