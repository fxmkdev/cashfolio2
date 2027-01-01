import { Box, Button } from "@mantine/core";
import { ResourceLimitError } from "@/shared/resources/resource-error";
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
import { expectActiveRange, monthlyHistory } from "./card.story-helpers";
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
    await expectActiveRange(card, "1Y");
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
    await expectActiveRange(card, "1Y");
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    const button = await card.findByRole("button", { name: "Retry" });
    await expectActiveRange(card, "1Y");
    await expect(within(picker).getAllByRole("option")).toHaveLength(13);
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    await expectActiveRange(card, "1Y");
    await expect(retry).toHaveBeenCalledTimes(2);
    await userEvent.click(button);
    await waitFor(() =>
      expect(within(picker).getAllByRole("option")).toHaveLength(61),
    );
    await expect(card.queryByRole("alert")).toBeNull();
    await expectActiveRange(card, "5Y");
  },
};

export const RevisionConflict: Story = {
  args: {
    loadHistory: fn<LoadReportHistory>(async ({ data }) => {
      if (data.before === "2024-07")
        throw new ResourceLimitError(
          "edited",
          409,
          0,
          "history_revision_changed",
        );
      return monthlyActuals(data);
    }),
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await expectActiveRange(card, "1Y");
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    await card.findByRole("button", { name: "Reload Dashboard" });
    await expect(card.queryByRole("button", { name: "Retry" })).toBeNull();
    await expectActiveRange(card, "1Y");
    await expect(within(picker).getAllByRole("option")).toHaveLength(13);
    await userEvent.selectOptions(picker, "2024-07");
    await expect(picker).toHaveValue("2024-07");
    await expect(card.getByRole("button", { name: "Dashboard" })).toBeVisible();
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
    await expectActiveRange(card, "3Y");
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
      card.queryByRole("toolbar", { name: "History Range" }),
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
    await expectActiveRange(card, "All");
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
    await expectActiveRange(card, "All");
    await userEvent.click(card.getByText("Monthly"));
    await card.findByText("Total");
    await userEvent.click(card.getByText("Yearly"));
    await expectActiveRange(card, "3Y");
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
      card.queryByRole("toolbar", { name: "History Range" }),
    ).toBeNull();
  },
};

export const Dropdown: Story = {
  args: Retry.args,
  beforeEach: Retry.beforeEach,
  play: async ({ canvasElement, args }) => {
    const region = await within(canvasElement).findByRole("region", {
      name: "Monthly History",
    });
    const card = within(region);
    const body = within(canvasElement.ownerDocument.body);
    const toolbar = () =>
      within(card.getByRole("toolbar", { name: "History Range" }));
    await expectActiveRange(card, "1Y");
    // Force AG's compact layout even on a wide test runner.
    region.style.width = "220px";
    await waitFor(() =>
      expect(toolbar().getAllByRole("button")).toHaveLength(1),
    );
    await userEvent.click(toolbar().getByRole("button", { name: "1Y" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "3Y" }));
    const retry = await card.findByRole("button", { name: "Retry" });
    await waitFor(() =>
      expect(toolbar().getByRole("button", { name: "1Y" })).toBeVisible(),
    );
    await userEvent.click(retry);
    await waitFor(() =>
      expect(toolbar().getByRole("button", { name: "3Y" })).toBeVisible(),
    );
    await expect(body.queryByRole("menuitem", { name: "3Y" })).toBeNull();
    region.style.width = "";
    await expectActiveRange(card, "3Y");
    await expect(args.loadHistory).toHaveBeenCalledTimes(3);
  },
};

export const SupersededRequest: Story = {
  args: {
    loadHistory: fn<LoadReportHistory>(async ({ data, signal }) => {
      if (data.before === "2024-07")
        await new Promise<void>((resolve) =>
          signal.addEventListener("abort", () => resolve(), { once: true }),
        );
      return monthlyActuals(data);
    }),
  },
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await expectActiveRange(card, "1Y");
    const button = card.getByRole("button", { name: "3Y" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(args.loadHistory).toHaveBeenCalledTimes(2));
    await expectActiveRange(card, "1Y");
    await expect(within(picker).getAllByRole("option")).toHaveLength(13);
    await userEvent.click(card.getByRole("button", { name: "6M" }));
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
