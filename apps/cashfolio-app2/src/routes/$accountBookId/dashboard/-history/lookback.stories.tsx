import { Box, Button } from "@mantine/core";
import { useState } from "react";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ReportPageView, type ReportPageViewProps } from "../-page-view";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import {
  chooseComparison,
  reportPageStoryMeta,
} from "../-page-view.story-meta";
import {
  historyBatch,
  loadWithPriorMonths,
  monthlyActuals,
  olderBook,
} from "./card.story-fixtures";
import { monthlyHistory } from "./card.story-helpers";
import type { LoadReportHistory } from "./use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Lookback",
  tags: ["regression", "!autodocs"],
  args: {
    ...reportPageStoryMeta.args,
    selectedPeriodValue: "2025-06",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2025-06"),
      minBookingDate: "2019-03-14",
      periodDateRange: { from: "2025-06-01", to: "2025-06-30" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) =>
      monthlyActuals(data),
    ),
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Months: Story = {
  render: (args) => (
    <Box maw={375}>
      <ReportPageView {...args} />
    </Box>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    const options = () => within(picker).getAllByRole("option");
    await expect(options()).toHaveLength(13);
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    await waitFor(() => expect(options()).toHaveLength(37));
    await expect(options()[1]).toHaveTextContent("July 2022");
    await expect(options().at(-1)).toHaveTextContent("June 2025");
    await userEvent.selectOptions(picker, "2022-07");
    await userEvent.click(card.getByRole("button", { name: "6M" }));
    await expect(picker).toHaveValue("");
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    await expect(picker).toHaveValue("");
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
    await userEvent.click(card.getByRole("button", { name: "All" }));
    await waitFor(() => expect(options()).toHaveLength(77));
    await expect(options()[1]).toHaveTextContent(/Mar 14.*31, 2019/);
    await expect(card.queryByText("Change")).toBeNull();
    await expect(card.queryByRole("button", { name: "Lines" })).toBeNull();
    const region = canvas.getByRole("region", { name: "Monthly History" });
    await expect(region.scrollWidth).toBeLessThanOrEqual(
      region.clientWidth + 1,
    );
  },
};

const retry = fn<LoadReportHistory>(async ({ data }) => monthlyActuals(data));
export const Retry: Story = {
  args: { loadHistory: retry },
  beforeEach: () => {
    retry
      .mockImplementationOnce(async ({ data }) => monthlyActuals(data))
      .mockRejectedValueOnce(new Error("Offline"));
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    const button = await card.findByRole("button", { name: "Retry" });
    await expect(card.getByRole("button", { name: "1Y" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(within(picker).getAllByRole("option")).toHaveLength(13);
    await userEvent.click(button);
    await waitFor(() =>
      expect(within(picker).getAllByRole("option")).toHaveLength(61),
    );
    await expect(card.queryByRole("alert")).toBeNull();
    await expect(card.getByRole("button", { name: "5Y" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

export const Back: Story = {
  args: {
    historyNavigation: {
      open: fn(),
      restoreKey: "source",
      restore: {
        view: { metric: "totalReturn", scope: "total" },
        yearly: false,
        lookback: "3Y",
        period: "2022-07",
        offset: 360,
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await waitFor(() => expect(picker).toHaveFocus());
    await expect(picker).toHaveValue("2022-07");
    await userEvent.click(card.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2022-07", lookback: "3Y" }),
      undefined,
    );
  },
};

function RefreshReport(props: ReportPageViewProps) {
  const [overview, setOverview] = useState(props.overview);
  return (
    <>
      <Button onClick={() => setOverview({ ...overview })}>
        Refresh Report
      </Button>
      <ReportPageView {...props} overview={overview} />
    </>
  );
}

export const RefreshAfterBack: Story = {
  args: Back.args,
  render: (args) => <RefreshReport {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    const picker = () => card.getByRole("combobox", { name: "Explore Period" });
    const refresh = canvas.getByRole("button", { name: "Refresh Report" });
    await waitFor(() => expect(picker()).toHaveValue("2022-07"));
    const initial = picker();
    await userEvent.click(refresh);
    await waitFor(() => expect(initial).not.toBeInTheDocument());
    await waitFor(() => expect(picker()).toHaveValue("2022-07"));
    await expect(picker()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    const cleared = picker();
    await userEvent.click(refresh);
    await waitFor(() => expect(cleared).not.toBeInTheDocument());
    await waitFor(() =>
      expect(within(picker()).getAllByRole("option")).toHaveLength(37),
    );
    await expect(picker()).toHaveValue("");
    await expect(refresh).toHaveFocus();
  },
};

export const YearToDate: Story = {
  args: {
    overview: olderBook,
    selectedPeriodValue: "2026",
    loadHistory: fn<LoadReportHistory>(async (request) => {
      if (request.data.contextYearOffset === 3)
        return {
          ...historyBatch,
          points: [
            {
              ...historyBatch.points[0],
              periodValue: "2022",
              periodEndDate: "2022-03-27",
            },
          ],
        };
      return loadWithPriorMonths(request);
    }),
  },
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    await card.findByText("Total");
    await expect(
      card.queryByRole("group", { name: "History Range" }),
    ).toBeNull();
    await userEvent.click(card.getByText("Yearly"));
    await card.findByRole("button", { name: "3Y" });
    await expect(card.queryByRole("button", { name: "Lines" })).toBeNull();
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await expect(within(picker).getAllByRole("option")).toHaveLength(4);
    await expect(picker.querySelector('[value="2023"]')).toBeNull();
    await userEvent.click(card.getByRole("button", { name: "All" }));
    await waitFor(() =>
      expect(within(picker).getAllByRole("option")).toHaveLength(6),
    );
    await expect(args.loadHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          contextYearOffset: 3,
          pageSize: 1,
          comparisonPeriod: "2026",
        }),
      }),
    );
    await expect(card.queryByText("Change")).toBeNull();
    await chooseComparison(canvasElement, "Historical Average");
    await expect(await card.findByText(/Average \(3 Years\)/)).toBeVisible();
    await expect(card.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.selectOptions(picker, "2022");
    await userEvent.click(card.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({
        period: "years_2022-01-01_2022-03-27",
        lookback: "All",
      }),
      undefined,
    );
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: "Show History · Expenses",
      }),
    );
    await card.findByRole("group", { name: "Expenses" });
    await waitFor(() =>
      expect(card.getByRole("button", { name: "All" })).toHaveAttribute(
        "aria-pressed",
        "true",
      ),
    );
    await userEvent.click(card.getByText("Monthly"));
    await card.findByText("Total");
    await userEvent.click(card.getByText("Yearly"));
    await expect(
      await card.findByRole("button", { name: "3Y" }),
    ).toHaveAttribute("aria-pressed", "true");
  },
};

export const ChangedPublication: Story = {
  args: {
    overview: olderBook,
    selectedPeriodValue: "2026",
    loadHistory: fn<LoadReportHistory>(async (request) => ({
      ...(await loadWithPriorMonths(request)),
      freshness: {
        userId: "user",
        revision: historyBatch.revision,
        utcDay: "2026-03-28",
        publication: request.data.comparisonPeriod
          ? "2026-03-27"
          : "2026-03-26",
        validUntil: 0,
      },
    })),
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await card.findByText("Total");
    await userEvent.click(card.getByText("Yearly"));
    await expect(
      await card.findByRole("button", { name: "Reload Dashboard" }),
    ).toBeVisible();
    await expect(
      card.queryByRole("group", { name: "History Range" }),
    ).toBeNull();
  },
};
