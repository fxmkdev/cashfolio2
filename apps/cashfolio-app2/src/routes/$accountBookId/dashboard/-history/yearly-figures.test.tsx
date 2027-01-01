import { MantineProvider } from "@mantine/core";
import { expect, it } from "vitest";
import { renderReport } from "../-render-test-helpers";
import { YearlyFigures } from "./yearly-figures";

function renderFigures(
  previous: number | null,
  average: number | null,
  balance = false,
  showComparisons = true,
) {
  return renderReport(
    <MantineProvider>
      <YearlyFigures
        balance={balance}
        showComparisons={showComparisons}
        seriesLabel={balance ? "Net Worth" : "Expenses / Groceries"}
        currencyFormatter={
          new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" })
        }
        summary={{
          current: 3000,
          previous,
          average,
          count: 3,
          points: [],
          range: "Jan 1 – Jun 15, 2026",
        }}
      />
    </MantineProvider>,
  );
}

it("keeps actuals without earlier years or changes while averaging", () => {
  const markup = renderFigures(2800, 2600, false, false);
  expect(markup).toContain('aria-label="€3,000.00"');
  expect(markup).toContain(">€3,000</button>");
  expect(markup).toContain("Jan 1 – Jun 15, 2026");
  expect(markup).not.toMatch(/Previous Year|Average|%/);
});

it("shows both signed differences for the selected category", () => {
  const markup = renderFigures(2800, 2600);
  expect(markup).toContain('aria-label="Expenses / Groceries"');
  expect(markup).toContain("Average (3 Years)");
  expect(markup).toContain("+€200.00 (+7.1%)");
  expect(markup).toContain(">+€200 (+7.1%)</button>");
  expect(markup).toContain("+€400.00 (+15.4%)");
});

it("shows the closing balance without an average and omits percentages for a negative baseline", () => {
  const markup = renderFigures(-100, null, true);
  expect(markup).toContain("Closing Balance");
  expect(markup).toContain("+€3,100.00");
  expect(markup).not.toContain("Average");
  expect(markup).not.toContain("%");
});

it("shows an unavailable previous year without a change", () => {
  const markup = renderFigures(null, null);
  expect(markup).toContain("—");
  expect(markup).not.toContain("+€");
});
