import { ResourceLimitError } from "@/shared/resources/resource-error";
import type { StoryObj } from "@storybook/react-vite";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import {
  loadHistory,
  lookbackOverview,
  monthlyActuals,
  overview,
} from "./card.story-fixtures";
import {
  expectActiveRange,
  monthlyHistory,
  visiblePeriods,
} from "./card.story-helpers";
import type { LoadReportHistory } from "./use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Loading",
  tags: ["regression", "!autodocs"],
  args: {
    ...reportPageStoryMeta.args,
    selectedPeriodValue: "2025-06",
    overview: lookbackOverview,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const SupersededRequest: Story = {
  args: {
    loadHistory: fn<LoadReportHistory>(async (request) => {
      const { data, signal } = request;
      if (data.annualReport) return loadHistory(request);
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
    await expectActiveRange(card, "6M");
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
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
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
    // Explicitly choosing 6M fixes those dates even though they match the default.
    await userEvent.click(button);
    await userEvent.click(await card.findByRole("button", { name: "Cancel" }));
    await userEvent.click(card.getByText("Yearly"));
    await waitFor(() => expect(visiblePeriods(card)).toEqual(["2025"]));
  },
};

export const CancelAutomaticRange: Story = {
  args: SupersededRequest.args,
  play: async ({ canvasElement, args }) => {
    const card = await monthlyHistory(within(canvasElement));
    await expectActiveRange(card, "6M");
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    const cancel = await card.findByRole("button", { name: "Cancel" });
    // Back should restore the automatic range, with no fixed viewport.
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.selectOptions(picker, "2025-04");
    await userEvent.click(card.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      {
        view: { metric: "totalReturn", scope: "total" },
        yearly: false,
        period: "2025-04",
        offset: expect.any(Number),
      },
      undefined,
    );
    await userEvent.click(cancel);
    await expectActiveRange(card, "6M");
    await userEvent.click(card.getByText("Yearly"));
    await expectActiveRange(card, "3Y");
    await expect(visiblePeriods(card)).toEqual(["2023", "2024", "2025"]);
  },
};

export const ZoomWhileExpanded: Story = {
  args: SupersededRequest.args,
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await expectActiveRange(card, "6M");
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

const scopeHistory = fn(loadHistory);
export const NarrowScope: Story = {
  args: { overview, selectedPeriodValue: "2026", loadHistory: scopeHistory },
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole("region", {
      name: "Monthly History",
    });
    region.style.maxWidth = "375px";
    const card = within(region);
    await card.findByText("Total");
    for (const scope of ["Groceries", "Food"]) {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      scopeHistory.mockImplementationOnce(async (request) => {
        await gate;
        return loadHistory(request);
      });
      let height: number;
      try {
        const metric = card.getByRole("textbox", { name: "Metric" });
        await userEvent.click(metric);
        await userEvent.clear(metric);
        await userEvent.type(metric, scope);
        await userEvent.click(await card.findByRole("option", { name: scope }));
        await card.findByText("Loading monthly history…");
        height = region.offsetHeight;
      } finally {
        release();
      }
      await card.findByRole("combobox", { name: "Explore Period" });
      await expect(Math.abs(region.offsetHeight - height)).toBeLessThanOrEqual(
        1,
      );
    }
    region.style.maxWidth = "";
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
    await expectActiveRange(card, "6M");
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    const button = await card.findByRole("button", { name: "Retry" });
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
    await userEvent.click(card.getByRole("button", { name: "5Y" }));
    await expectActiveRange(card, "6M");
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
    await expectActiveRange(card, "6M");
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    await userEvent.click(card.getByRole("button", { name: "3Y" }));
    await card.findByRole("button", { name: "Reload Dashboard" });
    await expect(card.queryByRole("button", { name: "Retry" })).toBeNull();
    await expectActiveRange(card, "6M");
    await expect(within(picker).getAllByRole("option")).toHaveLength(7);
    await userEvent.selectOptions(picker, "2025-06");
    await expect(picker).toHaveValue("2025-06");
    await expect(card.getByText("Current Period")).toBeVisible();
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
    await expectActiveRange(card, "6M");
    // Force AG's compact layout even on a wide test runner.
    region.style.width = "220px";
    await waitFor(() =>
      expect(toolbar().getAllByRole("button")).toHaveLength(1),
    );
    await userEvent.click(toolbar().getByRole("button", { name: "6M" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "3Y" }));
    const retry = await card.findByRole("button", { name: "Retry" });
    await waitFor(() =>
      expect(toolbar().getByRole("button", { name: "6M" })).toBeVisible(),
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
