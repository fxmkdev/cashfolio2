import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { Button, Group, TextInput } from "@mantine/core";
import { useState } from "react";
import { Temporal } from "@/shared/temporal";
import type { PeriodHistoryResponse } from "@/server/period-history";
import { HistoryChart } from "./-chart";
import { useHistoryChartModel } from "./-use-chart-model";
import type { HistoryMetric } from "./-page-types";

const points: PeriodHistoryResponse["points"] = Array.from(
  { length: 36 },
  (_, index) => {
    const month = Temporal.PlainYearMonth.from("2024-01").add({
      months: index,
    });
    return {
      periodValue: month.toString(),
      periodLabel: month.toString(),
      periodEndDate:
        month.toPlainDate({ day: month.daysInMonth }).toString() +
        "T00:00:00.000Z",
      // Both outliers are in the first 24 points but outside the default 1Y.
      totalReturn: index === 15 ? -100 : index === 16 ? 100 : 1,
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
    date: "2023-12-31T00:00:00.000Z",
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

function BackfillChart({ metric = "income" }: { metric?: HistoryMetric }) {
  const [phase, setPhase] = useState(0);
  const [state, setState] = useState("");
  const [selectedMetric, setSelectedMetric] = useState(metric);
  const model = useHistoryChartModel({
    accountBookId: "story",
    selectedMode: "month",
    selectedMetric,
    history: {
      ...history,
      points: phase === 0 ? points.slice(-24) : points,
      openingBalancePoint: phase < 2 ? null : history.openingBalancePoint,
    },
    isHistoryComplete: phase === 2,
    drillTarget: null,
    onAccountPeriodDoubleClick: fn(),
  });
  return (
    <>
      <Group>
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
                rangeY: current?.zoom?.rangeY,
                legend: current?.legend,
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
  const canvas = within(canvasElement);
  const capture = canvas.getByRole("button", { name: "Read Chart State" });
  const state = canvas.getByRole("textbox", { name: "Chart State" });
  await waitFor(async () => {
    await userEvent.click(capture);
    expect(JSON.parse((state as HTMLInputElement).value).rangeX).toBeDefined();
  });
  if (toggleLegend)
    await userEvent.click(
      canvas.getByRole("switch", { name: /^Cumulative Income, Legend item/ }),
    );
  await userEvent.click(capture);
  const initial = (state as HTMLInputElement).value;
  if (toggleLegend)
    expect(
      JSON.parse(initial).legend.find(
        (item: { itemId: string }) => item.itemId === "cumulativeMetric",
      ).visible,
    ).toBe(true);
  await userEvent.click(
    canvas.getByRole("button", { name: "Prepend Older Points" }),
  );
  await userEvent.click(capture);
  await expect(state).toHaveValue(initial);
  await userEvent.click(
    canvas.getByRole("button", { name: "Complete History" }),
  );
  await waitFor(() =>
    expect(canvas.getByRole("button", { name: /^All$/ })).toHaveAttribute(
      "aria-disabled",
      "false",
    ),
  );
  await waitFor(() =>
    expect(canvas.getByRole("button", { name: /^1Y$/ })).toHaveClass(
      /ag-charts-toolbar__button--active/,
    ),
  );
  await userEvent.click(capture);
  await expect(state).toHaveValue(initial);

  const sixMonths = canvas.getByRole("button", { name: /^6M$/ });
  await userEvent.click(sixMonths);
  await userEvent.click(capture);
  const selected = JSON.parse((state as HTMLInputElement).value).rangeX;
  const original = JSON.parse(initial).rangeX;
  expect(Date.parse(selected.start.value)).toBeGreaterThan(
    Date.parse(original.start.value),
  );
  expect(selected.end).toEqual(original.end);
  await expect(sixMonths).toHaveClass(/ag-charts-toolbar__button--active/);

  const minimum = canvas.getByRole("slider", { name: "Minimum" });
  await fireEvent.change(minimum, { target: { value: "25" } });
  await userEvent.click(capture);
  const adjusted = JSON.parse((state as HTMLInputElement).value).rangeX;
  expect(Date.parse(adjusted.start.value)).toBeLessThan(
    Date.parse(selected.start.value),
  );
  await expect(sixMonths).not.toHaveClass(/ag-charts-toolbar__button--active/);
}

export const PreservesViewportAndLegend: Story = {
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, true),
};

export const PreservesBalanceViewport: Story = {
  args: { metric: "netWorth" },
  play: async ({ canvasElement }) => checkBackfillState(canvasElement, false),
};

export const ShowsFullBalanceScaleAfterBackfill: Story = {
  args: { metric: "totalReturn" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const capture = canvas.getByRole("button", { name: "Read Chart State" });
    const state = canvas.getByRole("textbox", { name: "Chart State" });
    const readChart = async () => {
      await userEvent.click(capture);
      return JSON.parse((state as HTMLInputElement).value);
    };
    await waitFor(async () =>
      expect((await readChart()).rangeX.start.value).toBe(
        "2025-12-01T00:00:00.000Z",
      ),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Complete History" }),
    );
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^1Y$/ })).toHaveClass(
        /ag-charts-toolbar__button--active/,
      ),
    );

    for (const [label, end] of [
      ["Net Worth", 36_000],
      ["Assets", 54_000],
      ["Liabilities", 18_000],
    ] as const) {
      const fullScale = { start: 0, end };
      await userEvent.click(
        canvas.getByRole("button", { name: `Show ${label}` }),
      );
      await waitFor(async () =>
        expect((await readChart()).rangeY).toEqual(fullScale),
      );

      await userEvent.click(canvas.getByRole("button", { name: /^All$/ }));
      const all = await readChart();
      expect(all.rangeX.start.value).toBe(history.openingBalancePoint.date);
      expect(all.rangeY).toEqual(fullScale);

      await fireEvent.change(canvas.getByRole("slider", { name: "Minimum" }), {
        target: { value: "25" },
      });
      const adjusted = await readChart();
      expect(Date.parse(adjusted.rangeX.start.value)).toBeGreaterThan(
        Date.parse(all.rangeX.start.value),
      );
      expect(adjusted.rangeY).toEqual(fullScale);
    }
  },
};

export const PreservesAllRangeAcrossMetrics: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const capture = canvas.getByRole("button", { name: "Read Chart State" });
    const state = canvas.getByRole("textbox", { name: "Chart State" });
    const all = canvas.getByRole("button", { name: /^All$/ });
    await userEvent.click(
      canvas.getByRole("button", { name: "Complete History" }),
    );
    await waitFor(() => expect(all).toHaveAttribute("aria-disabled", "false"));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^1Y$/ })).toHaveClass(
        /ag-charts-toolbar__button--active/,
      ),
    );
    await userEvent.click(all);
    await waitFor(async () => {
      await userEvent.click(capture);
      expect(
        JSON.parse((state as HTMLInputElement).value).rangeX.start.value,
      ).toBe("2024-01-01T00:00:00.000Z");
    });
    const start = JSON.parse((state as HTMLInputElement).value).rangeX.start
      .value;
    await userEvent.click(
      canvas.getByRole("button", { name: "Show Net Worth" }),
    );
    await waitFor(async () => {
      await userEvent.click(capture);
      expect(
        Date.parse(
          JSON.parse((state as HTMLInputElement).value).rangeX.start.value,
        ),
      ).toBeLessThanOrEqual(Date.parse(start));
    });
    await userEvent.click(canvas.getByRole("button", { name: "Show Income" }));
    await waitFor(async () => {
      await userEvent.click(capture);
      expect(
        JSON.parse((state as HTMLInputElement).value).rangeX.start.value,
      ).toBe(start);
    });
  },
};
