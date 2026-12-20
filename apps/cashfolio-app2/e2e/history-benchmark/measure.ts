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
export type Scenario = "cold" | "warm" | "post-edit";
type Batch = HistoryMetricsBatchStats & { points: number };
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
    return {
      publications,
      firstChartMs: performance.getEntriesByName("history:chart")[0]?.startTime,
      completeMs:
        performance.getEntriesByName("history:complete")[0]?.startTime,
    };
  });
}

function verifyPublications(
  publications: Publication[],
  book: Household,
  mode: Mode,
  revision: string,
) {
  const total = mode === "month" ? book.months : book.years;
  const initial = Math.min(total, mode === "month" ? 24 : 10);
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

function readBatches(responses: Response[], total: number, scenario: Scenario) {
  const batches = responses.map((response) => {
    expect(response.status()).toBe(200);
    const header = response.headers()["x-history-benchmark"];
    expect(header, "Missing History cache statistics").toBeTruthy();
    const batch: Batch = JSON.parse(header);
    expect(batch.cacheReadMs).toBeGreaterThanOrEqual(0);
    expect(batch.points).toBeGreaterThan(0);
    expect(batch.uncacheablePoints).toBe(0);
    expect(batch.hits).toBe(scenario === "warm" ? batch.points : 0);
    expect(batch.misses).toBe(batch.points - batch.hits);
    if (scenario === "warm") expect(batch.calculationMs).toBe(0);
    else expect(batch.calculationMs).toBeGreaterThan(0);
    return batch;
  });
  expect(batches.reduce((count, batch) => count + batch.points, 0)).toBe(total);
  return batches;
}

export async function measure(
  page: Page,
  book: Household,
  mode: Mode,
  scenario: Scenario,
  revision: string,
) {
  const responses: Response[] = [];
  const collect = (response: Response) => {
    if (
      response.url().includes("/_serverFn/") &&
      response.url().includes("granularity")
    )
      responses.push(response);
  };
  page.on("response", collect);
  try {
    await page.goto(historyUrl(book, mode));
    const { publications, firstChartMs, completeMs } = await readMarks(page);
    expect(firstChartMs).toBeGreaterThan(0);
    expect(completeMs).toBeGreaterThanOrEqual(firstChartMs);
    const { initial, total, latestNetWorth } = verifyPublications(
      publications,
      book,
      mode,
      revision,
    );
    const batches = readBatches(responses, total, scenario);
    await expect(page.getByText("Loading earlier history…")).toHaveCount(0);
    await expect(
      page.locator(".ag-charts-wrapper canvas").first(),
    ).toBeVisible();
    const all = allButton(page);
    await expect(all).toBeEnabled();
    const defaultRange =
      mode === "month" ? "1Y" : book.years < 5 ? "All" : "5Y";
    await expect(
      page.getByRole("button", { name: defaultRange, exact: true }),
    ).toHaveClass(/ag-charts-toolbar__button--active/);
    await all.click();
    await expect(all).toHaveClass(/ag-charts-toolbar__button--active/);
    return {
      latestNetWorth,
      sample: {
        years: book.years,
        mode,
        scenario,
        initial,
        total,
        firstChartMs,
        completeMs,
        batches,
      },
    };
  } finally {
    page.off("response", collect);
  }
}
export type Sample = Awaited<ReturnType<typeof measure>>["sample"];
