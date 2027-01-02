import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { Box } from "@mantine/core";
import { ReportPageView } from "../-page-view";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import {
  olderBook,
  loadWithPriorMonths,
  monthlyActuals,
} from "./card.story-fixtures";
import { monthlyHistory } from "./card.story-helpers";
import type { LoadReportHistory } from "./use-report-history";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";

function account(
  name: string,
  parentValue?: HistoryScopeOption["parentValue"],
): HistoryScopeOption {
  return {
    kind: "account",
    value: `account:${name.toLowerCase()}`,
    label: name,
    treeLabel: name,
    parentValue,
  };
}

const load: LoadReportHistory = async (request) => {
  const batch = await loadWithPriorMonths(
    request.data.expenseScope === "total"
      ? { ...request, data: { ...request.data, expenseScope: undefined } }
      : request,
  );
  const { expenseScope: scope, breakdown } = request.data;
  if (!breakdown) return batch;
  const food: HistoryScopeOption = {
    kind: "group",
    value: "group:food",
    label: "Food",
  };
  return {
    ...batch,
    points: batch.points.map((point) => {
      const items =
        scope === food.value
          ? [
              account("Groceries", food.value),
              account("Restaurants", food.value),
            ]
          : [
              food,
              account("Housing"),
              account("Transport"),
              account("Health"),
              account("Travel"),
              account("Clothing"),
            ];
      const children = items.map((option, i) => ({
        option,
        amount: String(
          point.expenses === 0
            ? 0
            : i === 0
              ? point.expenses - (items.length - 1) * 10
              : 10,
        ),
      }));
      return { ...point, children };
    }),
  };
};

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Category Breakdown",
  tags: ["regression", "!autodocs"],
  args: {
    ...reportPageStoryMeta.args,
    overview: olderBook,
    selectedPeriodValue: "2026",
    loadHistory: load,
    historyNavigation: { open: fn() },
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

const previousIncome: LoadReportHistory = async ({ data }) => {
  const batch = monthlyActuals(data);
  const scope = data.incomeScope ?? "total";
  return {
    ...batch,
    scopeSelection: { ...batch.scopeSelection, income: scope },
    points: batch.points.map((point) => {
      const old = point.periodValue === "2023-01";
      const children = old
        ? [{ option: account("Bonus"), amount: "3000" }]
        : [{ option: account("Salary"), amount: "1000" }];
      return {
        ...point,
        income: old ? 3000 : scope === "total" ? 1000 : 0,
        ...(data.breakdown && { children }),
      };
    }),
  };
};
export const HistoricalIncome: Story = {
  args: {
    selectedPeriodValue: "2025-06",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2025-06"),
      maxDate: "2026-03-18",
      minBookingDate: "2019-03-14",
      periodDateRange: { from: "2025-06-01", to: "2025-06-30" },
    },
    loadHistory: fn(previousIncome),
  },
  render: (args) => (
    <Box maw={375}>
      <ReportPageView {...args} />
    </Box>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    await card.findByRole("combobox", { name: "Explore Period" });
    await userEvent.click(canvas.getByTestId("period-stat-card-income"));
    await userEvent.click(await card.findByText("Breakdown"));
    await card.findByRole("button", { name: "Salary" });
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    const bonus = await card.findByRole("button", { name: "Bonus" });
    await expect(args.loadHistory).toHaveBeenCalledTimes(4);
    const picker = () => card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.selectOptions(picker(), "2023-01");
    await userEvent.click(bonus);
    await card.findByRole("button", { name: "Category Ledger" });
    await expect(picker()).toHaveValue("2023-01");
    await expect(card.getByRole("textbox", { name: "Metric" })).toHaveValue(
      "Bonus",
    );
    await expect(card.getByRole("status")).toHaveTextContent("January 2023");
    await expect(card.queryByText("Breakdown")).toBeNull();
  },
};

async function openJune(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const card = await monthlyHistory(canvas);
  await card.findByRole("combobox", { name: "Explore Period" });
  await userEvent.click(canvas.getByTestId("period-stat-card-income"));
  await userEvent.click(await card.findByText("Breakdown"));
  await card.findByRole("button", { name: "Salary" });
  return card;
}

export const MissingQuote: Story = {
  args: {
    ...HistoricalIncome.args,
    loadHistory: async (request) => {
      const batch = await previousIncome(request);
      return {
        ...batch,
        points: batch.points.map((point) => {
          if (point.periodValue === "2025-05")
            return {
              ...point,
              income: 0,
              valuation: { income: "unavailable" as const },
              children: [
                {
                  option: account("Salary"),
                  amount: "0",
                  issue: "unavailable" as const,
                },
              ],
            };
          if (point.periodValue === "2025-04")
            return { ...point, income: 0, children: [] };
          return point;
        }),
      };
    },
  },
  play: async ({ canvasElement }) => {
    const card = await openJune(canvasElement);
    const warning = await card.findByText(/Valuation unavailable.*May 2025/);
    await expect(warning).toHaveAttribute("role", "status");
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await expect(
      within(picker).queryByRole("option", { name: /May 2025/ }),
    ).toBeNull();
    await userEvent.selectOptions(picker, "2025-04");
    await expect(picker).toHaveValue("2025-04");
    await expect(
      card.getByText(/Valuation unavailable.*May 2025/),
    ).toBeVisible();
    // Narrow January–June to June, then isolate the unavailable month.
    const zoom = card.getByRole("button", { name: "Zoom In" });
    for (let i = 0; i < 5; i++) await userEvent.click(zoom);
    await expect(zoom).toBeDisabled();
    await waitFor(() =>
      expect(card.queryByText(/Valuation unavailable/)).toBeNull(),
    );
    await userEvent.click(card.getByRole("button", { name: "Move Earlier" }));
    await card.findByText(/Valuation unavailable.*May 2025/);
    await expect(
      card.queryByRole("combobox", { name: "Explore Period" }),
    ).toBeNull();
  },
};

function drillWhileMoving(fail: boolean): Story {
  return {
    args: {
      ...HistoricalIncome.args,
      loadHistory: async (request) => {
        if (request.data.breakdown && request.data.before === "2025-01") {
          if (fail) throw new Error("Offline");
          await new Promise<void>((_, reject) =>
            request.signal.addEventListener(
              "abort",
              () => reject(request.signal.reason),
              { once: true },
            ),
          );
        }
        return previousIncome(request);
      },
    },
    play: async ({ canvasElement }) => {
      const card = await openJune(canvasElement);
      const picker = () =>
        card.getByRole("combobox", { name: "Explore Period" });
      await userEvent.selectOptions(picker(), "2025-06");
      await userEvent.click(card.getByRole("button", { name: "Move Earlier" }));
      await card.findByRole("button", { name: fail ? "Retry" : "Cancel" });
      await userEvent.click(card.getByRole("button", { name: /^Salary ·/ }));
      await card.findByRole("button", { name: "Category Ledger" });
      await expect(picker()).toHaveValue("2025-06");
      await expect(card.getByRole("status")).toHaveTextContent("June 2025");
    },
  };
}
export const DrillWhileLoading = drillWhileMoving(false);
export const DrillAfterFailure = drillWhileMoving(true);

export const EmptyWindow: Story = {
  args: {
    loadHistory: async (request) => {
      const batch = await load(request);
      return {
        ...batch,
        points: batch.points.map((point) => ({
          ...point,
          expenses: 0,
          ...(request.data.breakdown && { children: [] }),
        })),
      };
    },
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await userEvent.click(await card.findByRole("textbox", { name: "Metric" }));
    await userEvent.click(
      await card.findByRole("option", { name: "Expenses" }),
    );
    await userEvent.click(await card.findByText("Breakdown"));
    await expect(
      await card.findByText("No expenses were found for this period."),
    ).toBeVisible();
    await expect(card.getByRole("button", { name: "3Y" })).toBeEnabled();
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.selectOptions(picker, "2026-01");
    await expect(picker).toHaveValue("2026-01");
  },
};

export const DrillDown: Story = {
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    const selector = await card.findByRole("textbox", { name: "Metric" });
    await userEvent.click(selector);
    await userEvent.click(
      await card.findByRole("option", { name: "Expenses" }),
    );
    await userEvent.click(await card.findByText("Breakdown"));
    const food = await card.findByRole("button", { name: "Food" });
    await expect(card.queryByRole("button", { name: "Lines" })).toBeNull();
    await userEvent.click(card.getByRole("button", { name: "Other" }));
    await expect(card.getByRole("button", { name: "Travel" })).toBeVisible();
    const picker = () => card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.selectOptions(picker(), "2026-01");
    await expect(food).toHaveTextContent(/CHF 1.450.00/);
    await userEvent.click(card.getByRole("button", { name: "Expand Chart" }));
    await userEvent.click(food);
    await card.findByRole("button", { name: /Groceries/ });
    await expect(picker()).toHaveValue("2026-01");
    await userEvent.click(card.getByRole("button", { name: "Restore Chart" }));
    await expect(picker()).toHaveValue("2026-01");
    await userEvent.click(card.getByRole("button", { name: /Groceries/ }));
    await userEvent.click(
      await card.findByRole("button", { name: "Category Ledger" }),
    );
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2026-01" }),
      expect.objectContaining({ kind: "ledger" }),
    );
    await userEvent.click(card.getByRole("button", { name: "Food" }));
    await waitFor(() =>
      expect(card.getByRole("button", { name: /Restaurants/ })).toBeVisible(),
    );
    await expect(picker()).toHaveValue("2026-01");
  },
};
