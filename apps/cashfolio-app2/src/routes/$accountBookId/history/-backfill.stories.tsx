import { type HistoryMetric } from "@/shared/reporting/history-metric";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import { Button, Group, TextInput } from "@mantine/core";
import { useState } from "react";
import { fixtures, history, salary } from "./-backfill-story-fixtures";
import { HistoryChart } from "./-chart";
import { useHistoryChartModel } from "./-use-chart-model";
import type { HistoryPeriodMode } from "./-page-types";
import { checkBackfillState, rangeControls } from "./-range-story-helpers";

function BackfillChart({
  metric = "income",
  short = false,
  opening,
}: {
  metric?: HistoryMetric;
  short?: boolean;
  opening?: typeof history.openingBalancePoint;
}) {
  const [phase, setPhase] = useState(short ? 2 : 0);
  const [mode, setMode] = useState<HistoryPeriodMode>("month");
  const years = mode === "year";
  const fixture = fixtures[mode];
  const book = short ? fixture.short : fixture.full;
  const [state, setState] = useState("");
  const [selectedMetric, setSelectedMetric] = useState(metric);
  const [scoped, setScoped] = useState(false);
  const showSalary = scoped && !years && selectedMetric === "income";
  const recent = showSalary ? salary.recent : fixture.recent;
  const full = showSalary ? salary.full : book.points;
  const model = useHistoryChartModel({
    accountBookId: "story",
    selectedMode: mode,
    selectedMetric,
    history: {
      ...history,
      points: phase === 0 ? recent : full,
      scopeSelection: showSalary
        ? { ...history.scopeSelection, income: "account:salary" }
        : history.scopeSelection,
      openingBalancePoint:
        phase < 2 ? null : (opening ?? book.openingBalancePoint),
    },
    isHistoryComplete: phase === 2,
    selectedMetricSeriesLabel: showSalary ? "Salary" : undefined,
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
        {!years && !short && selectedMetric === "income" && (
          <Button
            onClick={() => {
              setScoped(true);
              setPhase(0);
            }}
          >
            Show Salary
          </Button>
        )}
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
                averages: showSalary
                  ? model.chartData
                      .slice(-24)
                      .map((point) => point.rollingAverageMetric)
                  : undefined,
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

export const PreservesViewportAndLegend: Story = {
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, true),
};

export const PreservesBalanceViewport: Story = {
  args: { metric: "netWorth" },
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, false),
};

export const GermanRangeControls: Story = {
  globals: { language: "de", locale: "en-CH" },
  tags: ["regression", "!autodocs"],
  name: "German Range Controls Interaction Test",
  args: { metric: "totalReturn" },
  play: async ({ canvasElement }) => {
    const { click } = rangeControls(canvasElement);
    const canvas = within(canvasElement);
    await click("Complete History");
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "1J" })).toHaveClass(
        "ag-charts-toolbar__button--active",
      ),
    );
    await expect(
      canvas.getByRole("slider", { name: "Mindestwert" }),
    ).toBeVisible();
    await click("3J");
    await click("Show Net Worth");
    await waitFor(async () => {
      await click("Read Chart State");
      const input = canvas.getByRole("textbox", {
        name: "Chart State",
      }) as HTMLInputElement;
      expect(JSON.parse(input.value).rangeX.start.value).toBe(
        "2023-12-31T00:00:00.000Z",
      );
      expect(canvas.getByRole("button", { name: "3J" })).toHaveClass(
        "ag-charts-toolbar__button--active",
      );
    });
    await click("Alle");
  },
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

export const RestoresAllDuringScopeRefresh: Story = {
  play: async ({ canvasElement }) => {
    const { click, check } = rangeControls(canvasElement);
    await click("Complete History");
    await check("1Y", "2025-12-01", "2026-12-01");
    await click("All");
    await check("All", "2023-01-01", "2026-12-01");
    await click("Show Salary");
    const partial = await check(null, "2025-01-01", "2026-12-01", true);
    expect(partial.averages.slice(0, 11)).toEqual(Array(11).fill(null));
    expect(partial.averages[11]).toBe(100);
    await click("Complete History");
    const complete = await check("All", "2023-01-01", "2026-12-01");
    expect(complete.averages.slice(0, 12)).toEqual(Array(12).fill(100));
  },
};

export const FirstMonthOfPartialBook: Story = {
  args: {
    short: true,
    opening: {
      ...history.openingBalancePoint,
      date: "2026-05-14T00:00:00.000Z",
    },
  },
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await check("All", "2026-05-01", "2026-12-01");
    await move("Maximum", 10);
    await check(null, "2026-05-01", "2026-05-01");
    await click("Show Net Worth");
    await check(null, "2026-05-14", "2026-05-31");
    await click("Show Income");
    await check(null, "2026-05-01", "2026-05-01");
  },
};

export const FirstYearWithOpeningOnJanuaryFirst: Story = {
  args: {
    short: true,
    opening: {
      ...history.openingBalancePoint,
      date: "2024-01-01T00:00:00.000Z",
    },
  },
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await check("All", "2026-05-01", "2026-12-01");
    await click("Yearly");
    await check("All", "2024-01-01", "2026-01-01");
    await move("Maximum", 20);
    await check(null, "2024-01-01", "2024-01-01");
    await click("Show Net Worth");
    await check(null, "2024-01-01", "2024-12-31");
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
    const { click, check, move, positions } = rangeControls(canvasElement);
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
    expect(positions()).toEqual([30, 70]);

    // A partial first and last bar report the same dates as the full domain.
    await move("Minimum", 4);
    await move("Maximum", 96);
    await check(null, "2015-01-01", "2026-01-01");
    await click("Show Assets");
    await check(null, "2015-01-01", "2026-12-31");
    await click("Show Income");
    await check(null, "2015-01-01", "2026-01-01");
    expect(positions()).toEqual([4, 96]);
  },
};

export const PreservesOneMonthFromBalance: Story = {
  args: { short: true, metric: "netWorth" },
  play: async ({ canvasElement }) => {
    const { click, check, move } = rangeControls(canvasElement);
    await check("All", "2026-04-30", "2026-12-31");
    await move("Minimum", 15);
    await move("Maximum", 20);
    await check(null, "2026-06-05T18:00:00Z", "2026-06-18");
    await click("Show Income");
    await check(null, "2026-06-01", "2026-06-01");
    await click("Show Assets");
    await check(null, "2026-06-05T18:00:00Z", "2026-06-18");
  },
};

export const PreservesOneYearFromFlow: Story = {
  play: async ({ canvasElement }) => {
    const { click, check, move, positions } = rangeControls(canvasElement);
    await click("Yearly");
    await click("Complete History");
    await check("5Y", "2021-01-01", "2026-01-01");
    await move("Minimum", 10);
    await move("Maximum", 14);
    await check(null, "2016-01-01", "2016-01-01");
    await click("Show Net Worth");
    await check(null, "2016-01-01", "2016-12-31");
    await click("Show Total Return");
    await check(null, "2016-01-01", "2016-01-01");
    expect(positions()).toEqual([10, 14]);
    await click("5Y");
    await check("5Y", "2021-01-01", "2026-01-01");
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
