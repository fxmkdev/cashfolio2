import { useState } from "react";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  resolveLifetimeRange,
  lifetimeLabel,
  type LifetimePreset,
} from "@/shared/reporting/lifetime-period";
import { addUtcDays } from "@/shared/date";
import { annualFixture } from "./-history/annual-history.test-support";
import { monthlyActuals } from "./-history/card.story-fixtures";
import { groceries } from "./-multi-year.story-fixtures";
import { ReportPageView, type ReportPageViewProps } from "./-page-view";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { getReportDetailPeriods } from "./-detail-periods";
import type { LoadReportHistory } from "./-history/use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Lifetime",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;

function example(
  kind: LifetimePreset,
  start = "2012-07-15",
): ReportPageViewProps["overview"] {
  const base = groceries(5);
  const { multiYear, year, from, toExclusive } = resolveLifetimeRange(
    { lifetime: kind, value: kind, year: null },
    new Date(base.maxDate),
    new Date(start),
  );
  const to = addUtcDays(toExclusive, -1);
  const expenses = kind === "all-time" ? 1590 : 1560;
  const food = {
    ...base.expenseBreakdown.hierarchy[0],
    amount: expenses,
    children: [
      { ...base.expenseBreakdown.hierarchy[0].children[0], amount: expenses },
    ],
  };
  return {
    ...base,
    multiYear,
    minBookingDate: start,
    selectedYear: year,
    selectedPeriodValue: kind,
    selectedPeriodSpecifier: kind,
    periodDateRange: { from: from.toISOString(), to: to.toISOString() },
    selectedPeriodLabel: !multiYear.yearCount
      ? null
      : kind === "all-time"
        ? lifetimeLabel(from, to, "en-US")
        : "2013–2025",
    expenseBreakdown: {
      ...base.expenseBreakdown,
      totalAmount: expenses,
      hierarchy: [food],
      tableHierarchy: [food],
    },
    historyScopeTotals: {
      income: {},
      cashFlow: {},
      expenses: { "group:food": expenses, "account:groceries": expenses },
    },
    stats: { ...base.stats, expenses },
  };
}
const lifetime = {
  "all-time": example("all-time"),
  "all-complete-years": example("all-complete-years"),
};

function Walkthrough(args: ReportPageViewProps) {
  const [overview, setOverview] = useState(args.overview);
  return (
    <ReportPageView
      {...args}
      overview={overview}
      selectedPeriodValue={overview.selectedPeriodValue}
      onPeriodChange={(value) => {
        args.onPeriodChange(value);
        if (value === "all-time" || value === "all-complete-years")
          setOverview(lifetime[value]);
      }}
      onBreakdownAccountDoubleClick={(id) =>
        args.onBreakdownAccountDoubleClick(
          id,
          getReportDetailPeriods(overview).ledger,
        )
      }
    />
  );
}

const history = fn<LoadReportHistory>(async ({ data }) => {
  if (data.granularity === "month") return monthlyActuals(data);
  const { batch } = annualFixture(data.pageSize);
  const first = Number(data.before) - data.pageSize;
  return {
    ...batch,
    referenceCurrency: "EUR",
    points: batch.points.map((point, index) => {
      const year = first + index;
      return {
        ...point,
        periodValue: String(year),
        periodLabel: String(year),
        periodStartDate: year === 2012 ? "2012-07-15" : year + "-01-01",
        periodEndDate: year === 2026 ? "2026-07-14" : year + "-12-31",
        expenses:
          year === 2020 ? 1560 : year === 2012 ? 10 : year === 2026 ? 20 : 0,
      };
    }),
  };
});

export const July2012: Story = {
  name: "July 2012 Lifetime Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: history,
    loadBreakdownAverages: fn(),
    loadBreakdownComparisons: fn(),
  },
  render: (args) => <Walkthrough {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    async function choose(name: string) {
      await userEvent.click(canvas.getByTestId("period-picker-trigger"));
      await userEvent.click(await body.findByRole("button", { name }));
    }
    const show = () => canvas.getByRole("combobox", { name: "Show As" });
    const expenses = () => canvas.getByTestId("period-stat-card-expenses");
    const initial = within(
      await canvas.findByRole("region", { name: "Monthly History" }),
    );
    await initial.findByText("Feb 2026");
    await expect(history).toHaveBeenCalledTimes(1);
    await choose("All Time");
    await canvas.findByRole("heading", { name: /Jul 15, 2012.*Jul 14, 2026/ });
    const trigger = canvas.getByTestId("period-picker-trigger");
    await userEvent.click(trigger);
    await userEvent.click(
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(trigger);
    await expect(
      within(await body.findByRole("dialog")).getByRole("button", {
        pressed: true,
      }),
    ).toHaveAccessibleName("All Time");
    await userEvent.keyboard("{Escape}");
    await expect(show()).toHaveValue("Total");
    await expect(show()).toBeDisabled();
    await expect(expenses()).toHaveTextContent("€1,590");
    await expect(
      canvas.queryByRole("button", { name: "Compare With" }),
    ).toBeNull();
    await expect(history).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          pageSize: 15,
          before: "2027",
          lifetimePeriod: "all-time_2012-07-15_2026-07-14",
        }),
      }),
    );
    await choose("All Complete Years");
    await within(
      await canvas.findByRole("region", { name: "Yearly History" }),
    ).findByText("2013–2025");
    await expect(show()).toHaveValue("Annual Average");
    await userEvent.click(show());
    await userEvent.click(
      await body.findByRole("option", { name: "Monthly Average" }),
    );
    await expect(expenses()).toHaveTextContent("€10");
    await userEvent.dblClick(canvas.getByTestId("period-breakdown-chart"));
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(canvas.getByTestId("period-breakdown-table"));
    await userEvent.dblClick(await table.findByText("Groceries"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "groceries",
      "all-complete-years_2013-01-01_2025-12-31",
    );
    await expect(history).toHaveBeenCalledTimes(3);
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
    await expect(args.loadBreakdownComparisons).not.toHaveBeenCalled();
    await choose("All Time");
    await expect(show()).toHaveValue("Total");
    await choose("All Complete Years");
    await expect(show()).toHaveValue("Monthly Average");
  },
};

export const OpenedToday: Story = {
  name: "No Completed Days Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: example("all-time", "2026-07-15"),
    selectedPeriodValue: "all-time",
    loadHistory: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "No completed days yet" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(
      within(
        await within(canvasElement.ownerDocument.body).findByTestId(
          "period-quick-picks",
        ),
      ).queryByRole("button", { name: "All Complete Years" }),
    ).toBeNull();
    await expect(args.loadHistory).not.toHaveBeenCalled();
  },
};

function mobile(language: string, allTime: string, complete: string): Story {
  return {
    tags: ["regression", "!autodocs"],
    globals: {
      language,
      locale: "en-US",
      viewport: { value: "cashfolioMobile", isRotated: false },
    },
    args: { overview: lifetime["all-time"], selectedPeriodValue: "all-time" },
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      await expect(
        canvas.getByRole("heading", { name: /Jul 15, 2012.*Jul 14, 2026/ }),
      ).toBeVisible();
      const trigger = canvas.getByTestId("period-picker-trigger");
      trigger.focus();
      await userEvent.keyboard("{Enter}");
      const body = within(canvasElement.ownerDocument.body);
      await expect(
        await body.findByRole("button", { name: allTime }),
      ).toHaveAttribute("aria-pressed", "true");
      const button = await body.findByRole("button", { name: complete });
      await userEvent.pointer([
        { keys: "[TouchA>]", target: button },
        { keys: "[/TouchA]" },
      ]);
      await expect(args.onPeriodChange).toHaveBeenCalledWith(
        "all-complete-years",
      );
    },
  };
}
export const GermanMobile = mobile(
  "de",
  "Gesamter Zeitraum",
  "Alle vollständigen Jahre",
);
export const SpanishMobile = mobile(
  "es",
  "Todo el período",
  "Todos los años completos",
);
