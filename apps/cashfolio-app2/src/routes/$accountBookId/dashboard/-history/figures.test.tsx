import { MantineProvider } from "@mantine/core";
import { expect, it, vi } from "vitest";
import { renderReport } from "../-render-test-helpers";
import { HistoryFigures, type HistoryComparison } from "./figures";
import { historyBatch, olderBook } from "./card.story-fixtures";
import type { FlowComparisonMode } from "@/shared/reporting/comparison-calendar";

function figures(
  mode?: FlowComparisonMode,
  amounts = [2400, 2600, 2800],
  balance = false,
  requestOverrides: Partial<NonNullable<HistoryComparison>["request"]> = {},
) {
  const points = amounts.map((value, index) => ({
    ...historyBatch.points[0],
    periodValue: String(2023 + index),
    ...(balance ? { netWorth: value } : { expenses: value }),
  }));
  return renderReport(
    <MantineProvider>
      <HistoryFigures
        overview={olderBook}
        metric={balance ? "netWorth" : "expenses"}
        seriesLabel={balance ? "Net Worth" : "Expenses / Groceries"}
        currencyFormatter={
          new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" })
        }
        current={3000}
        range="Jan 1 – Mar 27, 2026"
        comparison={
          mode && {
            mode,
            scoped: true,
            request: {
              loading: false,
              error: undefined,
              retry: vi.fn(),
              data: { ...historyBatch, points },
              ...requestOverrides,
            },
          }
        }
      />
    </MantineProvider>,
  );
}

it("shows only the total when comparison is off", () => {
  const markup = figures();
  expect(markup).toContain('aria-label="€3,000.00"');
  expect(markup).toContain("Jan 1 – Mar 27, 2026");
  expect(markup).not.toMatch(/Previous|Average|Change|%/);
});
it("uses one scoped comparison with the report cutoff", () => {
  const markup = figures("previous");
  expect(markup).toContain('aria-label="Expenses / Groceries"');
  expect(markup).toContain("Previous Period");
  expect(markup).toContain("Mar 27, 2025");
  expect(markup).toContain("+€200.00 (+7.1%)");
  expect(markup).toContain(">+€200 (+7.1%)</button>");
  expect(markup).not.toContain("Average");
});
it("reports one historical average including inactive windows", () => {
  const markup = figures("average", [0, 2400, 3600]);
  expect(markup).toContain("Average (3 Years)");
  expect(markup).toContain("+€1,000.00 (+50%)");
  expect(markup).not.toContain("Previous Period");
});
it("compares closing balances on their dates with no percentage for negative baselines", () => {
  const markup = figures("average", [100, 500, -100], true);
  expect(markup).toContain("Closing Balance");
  expect(markup).toContain("Mar 27, 2026");
  expect(markup).toContain("Mar 27, 2025");
  expect(markup).toContain("+€3,100.00");
  expect(markup).not.toMatch(/Average|%/);
});
it.each(["average", "previous"] as const)(
  "excludes changes for unavailable %s baselines",
  (mode) => {
    const point = {
      ...historyBatch.points[0],
      periodValue: "2025",
      expenses: 0,
      netWorth: 0,
    };
    const missing = {
      ...point,
      valuation: { expenses: "unavailable", netWorth: "unavailable" } as const,
    };
    const data = {
      ...historyBatch,
      points: [
        { ...point, periodValue: "2023" },
        { ...missing, periodValue: "2024" },
        mode === "average" ? point : missing,
      ],
    };
    const markup = figures(mode, [], false, { data });
    expect(markup).toContain("Valuation unavailable");
    expect(markup).not.toContain("Change");
    const balance = figures(mode, [], true, { data });
    expect(balance.includes("Valuation unavailable")).toBe(mode === "previous");
    expect(balance.includes("Change")).toBe(mode === "average");
  },
);

it("shows insufficient history and never invents a change", () => {
  const markup = figures("average", []);
  expect(markup).toContain("—");
  expect(markup).not.toContain("+€");
});
it.each([
  [{ loading: true }, "Loading comparison"],
  [{ error: "Failed" }, "Retry"],
  [{ data: null }, "Reload Dashboard"],
] as const)(
  "retains the actual while a scoped comparison is unavailable %j",
  (state, message) => {
    const html = figures("previous", [], false, state);
    expect(html).toContain("€3,000.00");
    expect(html).toContain(message);
    expect(html).not.toContain("Change");
  },
);
