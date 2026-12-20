import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Button, Group, TextInput } from "@mantine/core";
import { useState } from "react";
import { Temporal } from "@/shared/temporal";
import type { PeriodHistoryResponse } from "@/server/period-history";
import { HistoryChart } from "./-chart";
import { useHistoryChartModel } from "./-use-chart-model";
import type { HistoryMetric, HistoryPeriodMode } from "./-page-types";
import { rangeControls } from "./-range-story-helpers";

const points: PeriodHistoryResponse["points"] = Array.from(
  { length: 48 },
  (_, index) => {
    const month = Temporal.PlainYearMonth.from("2023-01").add({
      months: index,
    });
    return {
      periodValue: month.toString(),
      periodLabel: month.toString(),
      periodEndDate:
        month.toPlainDate({ day: month.daysInMonth }).toString() +
        "T00:00:00.000Z",
      // Both outliers are in the first 24 points but outside the default 1Y.
      totalReturn: index === 27 ? -100 : index === 28 ? 100 : 1,
      savings: 1,
      cashFlow: 1,
      income: 1,
      expenses: 0,
      gainsLosses: 0,
      assets: (index + 1) * 1_500,
      liabilities: (index + 1) * 500,
      netWorth: (index + 1) * 1_000,
    };
  },
);
const history: PeriodHistoryResponse = {
  referenceCurrency: "CHF",
  hasCashAccounts: true,
  points,
  openingBalancePoint: {
    date: "2022-12-31T00:00:00.000Z",
    label: "Opening Balance",
    assets: 0,
    liabilities: 0,
    netWorth: 0,
  },
  scopeOptions: {
    cashFlow: [],
    income: [],
    expenses: [],
    gainsLosses: [],
    netWorth: [],
  },
  scopeSelection: {
    cashFlow: "total",
    income: "total",
    expenses: "total",
    gainsLosses: "total",
    netWorth: "total",
  },
};

const yearly = points.slice(-12).map((point, index) => ({
  ...point,
  periodValue: String(2015 + index),
  periodLabel: String(2015 + index),
  periodEndDate: `${2015 + index}-12-31T00:00:00.000Z`,
}));
const fixtures = {
  month: {
    recent: points.slice(-24),
    full: history,
    short: {
      points: points.slice(-8),
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2026-04-30T00:00:00.000Z",
      },
    },
  },
  year: {
    recent: yearly.slice(-10),
    full: {
      points: yearly,
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2014-12-31T00:00:00.000Z",
      },
    },
    short: {
      points: yearly.slice(-3),
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2023-12-31T00:00:00.000Z",
      },
    },
  },
};

function BackfillChart({
  metric = "income",
  short = false,
}: {
  metric?: HistoryMetric;
  short?: boolean;
}) {
  const [phase, setPhase] = useState(short ? 2 : 0);
  const [mode, setMode] = useState<HistoryPeriodMode>("month");
  const years = mode === "year";
  const fixture = fixtures[mode];
  const book = short ? fixture.short : fixture.full;
  const [state, setState] = useState("");
  const [selectedMetric, setSelectedMetric] = useState(metric);
  const model = useHistoryChartModel({
    accountBookId: "story",
    selectedMode: mode,
    selectedMetric,
    history: {
      ...history,
      points: phase === 0 ? fixture.recent : book.points,
      openingBalancePoint: phase < 2 ? null : book.openingBalancePoint,
    },
    isHistoryComplete: phase === 2,
    drillTarget: null,
    onAccountPeriodDoubleClick: fn(),
  });
  return (
    <>
      <Group>
        <Button onClick={() => setMode(years ? "month" : "year")}>
          {years ? "Monthly" : "Yearly"}
        </Button>
        <Button onClick={() => setSelectedMetric("totalReturn")}>
          Show Total Return
        </Button>
        <Button onClick={() => setSelectedMetric("income")}>Show Income</Button>
        <Button onClick={() => setSelectedMetric("netWorth")}>
          Show Net Worth
        </Button>
        <Button onClick={() => setSelectedMetric("assets")}>Show Assets</Button>
        <Button onClick={() => setSelectedMetric("liabilities")}>
          Show Liabilities
        </Button>
        <Button onClick={() => setPhase(1)}>Prepend Older Points</Button>
        <Button onClick={() => setPhase(2)}>Complete History</Button>
        <Button
          onClick={async () => {
            await model.chartRef.current?.waitForUpdate();
            const current = model.chartRef.current?.getState();
            setState(
              JSON.stringify({
                rangeX: current?.zoom?.rangeX,
                ratioX: current?.zoom?.ratioX,
                rangeY: current?.zoom?.rangeY,
                legend: current?.legend ?? [],
              }),
            );
          }}
        >
          Read Chart State
        </Button>
      </Group>
      <TextInput label="Chart State" value={state} readOnly />
      <div style={{ height: 500 }}>
        <HistoryChart {...model} />
      </div>
    </>
  );
}

const meta = {
  title: "Screens/History/Backfill",
  component: BackfillChart,
} satisfies Meta<typeof BackfillChart>;
export default meta;
type Story = StoryObj<typeof meta>;

async function checkBackfillState(
  canvasElement: HTMLElement,
  toggleLegend: boolean,
) {
  const { click, check, move } = rangeControls(canvasElement);
  const start = toggleLegend ? "2025-12-01" : "2025-12-31";
  const end = toggleLegend ? "2026-12-01" : "2026-12-31";
  await check(null, start, end, true);
  if (toggleLegend)
    await userEvent.click(
      within(canvasElement).getByRole("switch", {
        name: /^Cumulative Income, Legend item/,
      }),
    );
  const initial = await check(null, start, end, true);
  if (toggleLegend)
    expect(initial.legend).toContainEqual(
      expect.objectContaining({ itemId: "cumulativeMetric", visible: true }),
    );
  await click("Prepend Older Points");
  expect(await check(null, start, end, true)).toEqual(initial);
  await click("Complete History");
  expect(await check("1Y", start, end)).toEqual(initial);

  await click("6M");
  await check("6M", toggleLegend ? "2026-06-01" : "2026-06-30", end);
  await move("Minimum", 25);
  await check(null, toggleLegend ? "2024-01-01" : "2023-12-31T06:00:00Z", end);
}

export const PreservesViewportAndLegend: Story = {
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, true),
};

export const PreservesBalanceViewport: Story = {
  args: { metric: "netWorth" },
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, false),
};

export const SyncsMonthlyRanges: Story = {
  args: { metric: "totalReturn" },
  play: async ({ canvasElement }) => {
    const { click, check } = rangeControls(canvasElement);
    await click("Complete History");
    await check("1Y", "2025-12-01", "2026-12-01");
    await click("Show Net Worth");
    await check("1Y", "2025-12-31", "2026-12-31");
    await click("6M");
    await check("6M", "2026-06-30", "2026-12-31");
    await click("Show Income");
    await check("6M", "2026-06-01", "2026-12-01");
    await click("3Y");
    await check("3Y", "2023-12-01", "2026-12-01");
    await click("Show Assets");
    await check("3Y", "2023-12-31", "2026-12-31");
    await click("Show Liabilities");
    await check("3Y", "2023-12-31", "2026-12-31");
    await click("All");
    await check("All", "2022-12-31", "2026-12-31");
    await click("Show Total Return");
    await check("All", "2023-01-01", "2026-12-01");
  },
};

export const SyncsYearlyRanges: Story = {
  play: async ({ canvasElement }) => {
    const { click, check } = rangeControls(canvasElement);
    await click("Yearly");
    await check(null, "2021-01-01", "2026-01-01", true);
    await click("Complete History");
    await check("5Y", "2021-01-01", "2026-01-01");
    await click("Show Assets");
    await check("5Y", "2021-12-31", "2026-12-31");
    await click("3Y");
    await check("3Y", "2023-12-31", "2026-12-31");
    await click("Show Income");
    await check("3Y", "2023-01-01", "2026-01-01");
    await click("10Y");
    await check("10Y", "2016-01-01", "2026-01-01");
    await click("Show Net Worth");
    await check("10Y", "2016-12-31", "2026-12-31");
    await click("All");
    await check("All", "2014-12-31", "2026-12-31");
    await click("Show Total Return");
    await check("All", "2015-01-01", "2026-01-01");
    await click("Show Liabilities");
    await check("All", "2014-12-31", "2026-12-31");
    await click("Monthly");
    await check("1Y", "2025-12-31", "2026-12-31");
    await click("Show Income");
    await check("1Y", "2025-12-01", "2026-12-01");
  },
};

export const ShortBooksShowAll: Story = {
  args: { short: true },
  play: async ({ canvasElement }) => {
    const { click, check } = rangeControls(canvasElement);
    await check("All", "2026-05-01", "2026-12-01");
    await click("Show Net Worth");
    await check("All", "2026-04-30", "2026-12-31");
    await click("Yearly");
    await check("All", "2023-12-31", "2026-12-31");
    await click("Show Income");
    await check("All", "2024-01-01", "2026-01-01");
  },
};

export const SyncsRangesDuringBackfill: Story = {
  play: async ({ canvasElement }) => {
    const { click, check } = rangeControls(canvasElement);
    await check(null, "2025-12-01", "2026-12-01", true);
    await click("Show Net Worth");
    await check(null, "2025-12-31", "2026-12-31", true);
    await click("Prepend Older Points");
    await check(null, "2025-12-31", "2026-12-31", true);
    await click("Show Income");
    await check(null, "2025-12-01", "2026-12-01", true);
    await click("Complete History");
    await check("1Y", "2025-12-01", "2026-12-01");
  },
};

export const PreservesCustomDates: Story = {
  args: { metric: "netWorth" },
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await click("Complete History");
    await check("1Y", "2025-12-31", "2026-12-31");
    await move("Minimum", 30);
    await move("Maximum", 70);
    // 30% and 70% of 1,461 days span two partial months.
    const from = "2024-03-13T07:12:00Z";
    const to = "2025-10-18T16:48:00Z";
    await check(null, from, to);
    for (const view of ["Assets", "Net Worth"]) {
      await click("Show Income");
      await check(null, "2024-03-01", "2025-10-01");
      await click(`Show ${view}`);
      await check(null, from, to);
    }
    await click("1Y");
    await click("Show Total Return");
    await check("1Y", "2025-12-01", "2026-12-01");
  },
};

export const PreservesCustomFlowPeriods: Story = {
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await click("Yearly");
    await click("Complete History");
    await check("5Y", "2021-01-01", "2026-01-01");
    await move("Minimum", 30);
    await move("Maximum", 70);
    await check(null, "2018-01-01", "2023-01-01");
    await click("Show Net Worth");
    await check(null, "2018-01-01", "2023-12-31");
    await click("Show Total Return");
    await check(null, "2018-01-01", "2023-01-01");
  },
};

export const ShowsFullBalanceScaleAfterBackfill: Story = {
  args: { metric: "totalReturn" },
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await check(null, "2025-12-01", "2026-12-01", true);
    await click("Complete History");
    await check("1Y", "2025-12-01", "2026-12-01");
    const customStart = "2023-12-31T06:00:00Z";
    for (const [label, end] of [
      ["Net Worth", 48_000],
      ["Assets", 72_000],
      ["Liabilities", 24_000],
    ] as const) {
      const fullScale = { start: 0, end };
      await click(`Show ${label}`);
      const afterSwitch =
        label === "Net Worth"
          ? await check("1Y", "2025-12-31", "2026-12-31")
          : await check(null, customStart, "2026-12-31");
      expect(afterSwitch.rangeY).toEqual(fullScale);
      await click("All");
      expect((await check("All", "2022-12-31", "2026-12-31")).rangeY).toEqual(
        fullScale,
      );
      await move("Minimum", 25);
      expect((await check(null, customStart, "2026-12-31")).rangeY).toEqual(
        fullScale,
      );
    }
  },
};

export const PreservesAllRangeAcrossMetrics: Story = {
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await click("Complete History");
    await check("1Y", "2025-12-01", "2026-12-01");
    await click("All");
    await check("All", "2023-01-01", "2026-12-01");
    await click("Show Net Worth");
    await check("All", "2022-12-31", "2026-12-31");
    await move("Minimum", 25);
    await move("Minimum", 0);
    await check(null, "2022-12-31", "2026-12-31");
    // Clicking All at the full extent selects the preset without a zoom event.
    await click("All");
    await check("All", "2022-12-31", "2026-12-31");
    await click("Show Income");
    await check("All", "2023-01-01", "2026-12-01");
  },
};
