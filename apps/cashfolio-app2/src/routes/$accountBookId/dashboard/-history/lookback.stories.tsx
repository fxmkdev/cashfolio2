import { Box, Button } from "@mantine/core";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import { useState } from "react";
import type { StoryObj } from "@storybook/react-vite";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { ReportPageView, type ReportPageViewProps } from "../-page-view";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import {
  chooseComparison,
  reportPageStoryMeta,
} from "../-page-view.story-meta";
import {
  historyBatch,
  loadHistory,
  loadWithPriorMonths,
  monthlyActuals,
  olderBook,
} from "./card.story-fixtures";
import {
  expectActiveRange,
  monthlyHistory,
  selectGroceries,
} from "./card.story-helpers";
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
      maxDate: "2026-03-18",
      minBookingDate: "2019-03-14",
      periodDateRange: { from: "2025-06-01", to: "2025-06-30" },
    },
    loadHistory: fn<LoadReportHistory>(async (request) =>
      request.data.annualReport
        ? loadHistory(request)
        : monthlyActuals(request.data),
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
    await expectActiveRange(card, "Report");
    await expect(options()).toHaveLength(2);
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
    await waitFor(() => expect(options()).toHaveLength(86));
    await expect(options()[1]).toHaveTextContent(/Mar 14.*31, 2019/);
    await expect(card.queryByText("Change")).toBeNull();
    await expect(card.getByRole("button", { name: "Lines" })).toBeVisible();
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
    await expectActiveRange(card, "Report");
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    const button = await card.findByRole("button", { name: "Retry" });
    await expectActiveRange(card, "Report");
    await expect(within(picker).getAllByRole("option")).toHaveLength(2);
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    await expectActiveRange(card, "Report");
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
    await expectActiveRange(card, "Report");
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    await card.findByRole("button", { name: "Reload Dashboard" });
    await expect(card.queryByRole("button", { name: "Retry" })).toBeNull();
    await expectActiveRange(card, "Report");
    await expect(within(picker).getAllByRole("option")).toHaveLength(2);
    await userEvent.selectOptions(picker, "2025-06");
    await expect(picker).toHaveValue("2025-06");
    await expect(card.getByText("Current Period")).toBeVisible();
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
    loadHistory: fn(loadWithPriorMonths),
  },
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    await card.findByText("Total");
    await expect(
      card.getByRole("toolbar", { name: "History Range" }),
    ).toBeVisible();
    await userEvent.click(card.getByText("Yearly"));
    await card.findByRole("button", { name: "3Y" });
    await expect(card.getByRole("button", { name: "Lines" })).toBeVisible();
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await expect(within(picker).getAllByRole("option")).toHaveLength(2);
    await expect(picker.querySelector('[value="2023"]')).toBeNull();
    await userEvent.click(card.getByRole("button", { name: "All" }));
    await waitFor(() =>
      expect(within(picker).getAllByRole("option")).toHaveLength(7),
    );
    await expect(args.loadHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          annualReport: true,
          pageSize: 5,
          lifetimePeriod: "all-time_2021-03-01_2025-12-31",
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
        period: "2022",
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
    await card.findByRole("combobox", { name: "Explore Period" });
    await userEvent.click(card.getByText("Yearly"));
    await expectActiveRange(card, "All");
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
        publication: request.data.annualReport ? "2026-03-27" : "2026-03-26",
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
    await expectActiveRange(card, "Report");
    // Force AG's compact layout even on a wide test runner.
    region.style.width = "220px";
    await waitFor(() =>
      expect(toolbar().getAllByRole("button")).toHaveLength(1),
    );
    await userEvent.click(toolbar().getByRole("button", { name: "Report" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "3Y" }));
    const retry = await card.findByRole("button", { name: "Retry" });
    await waitFor(() =>
      expect(toolbar().getByRole("button", { name: "Report" })).toBeVisible(),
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
    await expectActiveRange(card, "Report");
    const region = within(canvasElement).getByRole("region", {
      name: "Monthly History",
    });
    const plot = region.querySelector("canvas")!;
    const geometry = () => ({
      height: region.offsetHeight,
      plot:
        plot.getBoundingClientRect().top - region.getBoundingClientRect().top,
      picker:
        picker.getBoundingClientRect().top - region.getBoundingClientRect().top,
    });
    const initial = geometry();
    const button = card.getByRole("button", { name: "3Y" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(args.loadHistory).toHaveBeenCalledTimes(2));
    await expectActiveRange(card, "Report");
    await expect(within(picker).getAllByRole("option")).toHaveLength(2);
    const loading = await card.findByText("Loading monthly history…");
    await expect(loading.closest('[role="status"]')).toBeVisible();
    await expect(plot).toBeVisible();
    await expect(geometry()).toEqual(initial);
    await userEvent.click(card.getByRole("button", { name: "6M" }));
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(card.queryByText("Loading monthly history…")).toBeNull(),
    );
    await expect(card.queryByRole("button", { name: "Cancel" })).toBeNull();
  },
};

export const ZoomWhileExpanded: Story = {
  args: SupersededRequest.args,
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await expectActiveRange(card, "Report");
    await userEvent.click(card.getByRole("button", { name: "Expand Chart" }));
    await userEvent.click(card.getByRole("button", { name: "1Y" }));
    await expectActiveRange(card, "1Y");
    const plot = canvasElement.querySelector(
      '[data-report-section="history"] canvas',
    )!;
    const cancelZoom = async () => {
      await card.findByText("Loading monthly history…");
      await expect(plot).toBeVisible();
      await userEvent.click(card.getByRole("button", { name: "Cancel" }));
      await expectActiveRange(card, "1Y");
      await waitFor(() =>
        expect(card.queryByText("Loading monthly history…")).toBeNull(),
      );
    };
    // Zoom beyond the cached twelve months with both controls.
    await userEvent.click(card.getByRole("button", { name: "Zoom Out" }));
    await cancelZoom();
    const minimum = card.getByRole("slider", { name: "Minimum" });
    await fireEvent.change(minimum, { target: { value: "50" } });
    await cancelZoom();
    await userEvent.click(card.getByRole("button", { name: "Restore Chart" }));
  },
};

export const Groceries: Story = {
  args: {
    selectedPeriodValue: "2025",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2025"),
      minBookingDate: "2019-03-14",
      periodDateRange: { from: "2025-01-01", to: "2025-12-31" },
      maxDate: "2026-03-18",
      currentMonthValue: "2026-03",
      historyScopeTotals: olderBook.historyScopeTotals,
    },
    loadHistory: fn<LoadReportHistory>(async (request) => {
      if (request.data.annualReport) return loadHistory(request);
      const batch = monthlyActuals(request.data);
      if (!request.data.expenseScope) return batch;
      return {
        ...batch,
        scopeSelection: {
          ...batch.scopeSelection,
          expenses: request.data.expenseScope,
        },
        points: batch.points.map((p) => ({ ...p, expenses: 50 })),
      };
    }),
  },
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    const picker = () => card.getByRole("combobox", { name: "Explore Period" });
    const periods = () =>
      Array.from((picker() as HTMLSelectElement).options)
        .slice(1)
        .map((o) => o.value);
    const click = async (name: string) =>
      userEvent.click(card.getByRole("button", { name }));
    await expectActiveRange(card, "Report");
    const selector = await selectGroceries(card);
    await card.findByText(/600/);
    await expect(periods()).toHaveLength(12);
    await click("3Y");
    await waitFor(() => expect(periods()).toHaveLength(36));
    await expect(periods()[0]).toBe("2023-01");
    await expect(periods().at(-1)).toBe("2025-12");
    await userEvent.click(card.getByText("Yearly"));
    await waitFor(() => expect(periods()).toEqual(["2023", "2024", "2025"]));
    await click("Move Earlier");
    await waitFor(() => expect(periods()).toEqual(["2022", "2023", "2024"]));
    await card.findByText(/Report outside visible range/);
    await click("All");
    await waitFor(() => expect(periods().at(-1)).toBe("2026"));
    await expect(card.getByText(/600/)).toBeVisible();
    await expect(selector).toHaveValue("Groceries");
    await click("Report");
    await waitFor(() => expect(periods()).toEqual(["2025"]));
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};

export const Expanded: Story = {
  args: Groceries.args,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    const button = (name: string) => card.getByRole("button", { name });
    await expectActiveRange(card, "Report");
    const metric = await selectGroceries(card);
    await card.findByText(/600/);
    await userEvent.click(button("3Y"));
    await expectActiveRange(card, "3Y");
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.selectOptions(picker, "2025-09");
    const plot = canvas
      .getByRole("region", { name: "Monthly History" })
      .querySelector("canvas");
    await expect(plot).toBeVisible();
    button("Expand Chart").focus();
    const scrollY = window.scrollY;
    await userEvent.click(button("Expand Chart"));
    const dialog = canvas.getByRole("dialog", { name: "History" });
    await waitFor(() => expect(button("Restore Chart")).toHaveFocus());
    await expect(dialog).toContainElement(plot);
    await expect(picker).toHaveValue("2025-09");
    await expectActiveRange(card, "3Y");
    await userEvent.click(button("6M"));
    await expectActiveRange(card, "6M");
    await userEvent.click(button("Restore Chart"));
    await expect(window.scrollY).toBe(scrollY);
    await expect(button("Expand Chart")).toHaveFocus();
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
    await expect(picker).toHaveValue("2025-09");
    await expect(metric).toHaveValue("Groceries");
    await expect(card.getByText(/600/)).toBeVisible();
    await expect(plot).toBeVisible();
    await userEvent.click(button("Expand Chart"));
    await userEvent.click(metric);
    await userEvent.keyboard("{Escape}");
    await expect(picker).toHaveValue("2025-09");
    await userEvent.keyboard("{Escape}");
    await expect(picker).toHaveValue("");
    await expect(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(button("Expand Chart")).toHaveFocus();
    await expect(args.loadHistory).toHaveBeenCalledTimes(3);
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};
