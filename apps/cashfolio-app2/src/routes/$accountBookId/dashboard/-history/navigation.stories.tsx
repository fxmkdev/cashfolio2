import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { loadWithPriorMonths, olderBook } from "./card.story-fixtures";
import { selectGroceries } from "./card.story-helpers";
import { annualFixture } from "./annual-history.test-support";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Navigation",
  tags: ["regression", "!autodocs"],
  args: {
    ...reportPageStoryMeta.args,
    overview: olderBook,
    selectedPeriodValue: "2026",
    loadHistory: loadWithPriorMonths,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

const view = { metric: "expenses", scope: "account:groceries" } as const;
const annual = annualFixture(3, 3);
export const AnnualValuations: Story = {
  args: {
    overview: annual.overview,
    selectedPeriodValue: annual.overview.selectedPeriodValue,
    historyNavigation: { open: fn() },
    loadHistory: async () => ({
      ...annual.batch,
      points: annual.batch.points.map((point, i) => ({
        ...point,
        valuation: { totalReturn: i === 0 ? "unavailable" : "partial" },
      })),
    }),
  },
  play: async ({ canvasElement, args }) => {
    const card = within(
      await within(canvasElement).findByRole("region", {
        name: "Yearly History",
      }),
    );
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await expect(within(picker).getAllByRole("option")).toHaveLength(3);
    await expect(picker.querySelector('[value="2023"]')).toBeNull();
    await userEvent.selectOptions(picker, "2024");
    await expect(card.getByRole("status")).toHaveTextContent("Partial Data");
    await userEvent.click(card.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2024", yearly: true }),
      undefined,
    );
  },
};

export const Explore: Story = {
  args: { historyNavigation: { open: fn() } },
  play: async ({ canvasElement, args }) => {
    const region = await within(canvasElement).findByRole("region", {
      name: "Monthly History",
    });
    const card = within(region);
    await card.findByText("Total");
    await selectGroceries(card);
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    region.scrollIntoView({ block: "center" });
    const open = args.historyNavigation!.open;
    await waitFor(async () => {
      const target = region.querySelector<HTMLElement>(
        ".ag-charts-series-area",
      )!;
      const box = target.getBoundingClientRect();
      const coords = {
        clientX: box.left + box.width / 6,
        clientY: box.top + box.height / 2,
      };
      await userEvent.pointer({ target, coords });
      const tooltip =
        canvasElement.ownerDocument.querySelector(".ag-charts-tooltip");
      expect(tooltip).toBeVisible();
      expect(tooltip).toHaveTextContent("Groceries");
      await userEvent.pointer({ target, coords, keys: "[MouseLeft]" });
      expect(picker).toHaveValue("2026-01");
    });
    await expect(card.getByRole("status")).toHaveTextContent("January 2026");
    const marchBar = () => {
      const target = region.querySelector<HTMLElement>(
        ".ag-charts-series-area",
      )!;
      const box = target.getBoundingClientRect();
      return {
        target,
        coords: {
          clientX: box.left + (box.width * 5) / 6,
          clientY: box.top + box.height * 0.85,
        },
      };
    };
    const march = within(picker).getByRole("option", {
      name: /Mar 1.*27, 2026/,
    });
    await waitFor(async () => {
      await userEvent.pointer(marchBar());
      expect(
        canvasElement.ownerDocument.querySelector(".ag-charts-tooltip"),
      ).toHaveTextContent(march.textContent!);
    });
    await expect(picker).toHaveValue("2026-01");
    await expect(open).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await expect(picker).toHaveFocus();
    await expect(picker).toHaveValue("");
    await userEvent.selectOptions(picker, "2026-02");
    await expect(card.getByRole("status")).toHaveTextContent(
      /Groceries.*0\.00/,
    );
    await userEvent.tab();
    await expect(card.getByRole("button", { name: "Dashboard" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2026-02", view, yearly: false }),
      undefined,
    );
    await userEvent.selectOptions(picker, "2026-03");
    await userEvent.pointer({
      target: card.getByRole("button", { name: "Category Ledger" }),
      keys: "[TouchA]",
    });
    await expect(open).toHaveBeenLastCalledWith(
      expect.objectContaining({ period: "months_2026-03-01_2026-03-27", view }),
      { kind: "ledger", accountId: "groceries" },
    );
    await userEvent.click(card.getByText("Yearly"));
    await card.findByRole("option", { name: /2026/ });
    await expect(
      card.queryByRole("button", { name: "Category Ledger" }),
    ).toBeNull();
  },
};

export const Restore: Story = {
  args: {
    historyNavigation: {
      open: fn(),
      restoreKey: "source",
      restore: {
        view,
        yearly: true,
        period: "2025",
        lookback: "3Y",
        offset: 340,
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const card = within(
      await within(canvasElement).findByRole("region", {
        name: "Yearly History",
      }),
    );
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await waitFor(() => expect(picker).toHaveFocus());
    await expect(picker).toHaveValue("2025");
    await expect(card.getByRole("status")).toHaveTextContent(/2025/);
    await expect(card.getByRole("textbox", { name: "Metric" })).toHaveValue(
      "Groceries",
    );
    await userEvent.click(card.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({
        view,
        yearly: true,
        period: "2025",
        lookback: "3Y",
      }),
      undefined,
    );
    await userEvent.selectOptions(picker, "2026");
    await expect(card.getByText("Current Period")).toBeVisible();
    await expect(card.queryByRole("button", { name: "Dashboard" })).toBeNull();
    await expect(
      card.getByRole("button", { name: "Category Ledger" }),
    ).toBeVisible();
  },
};

let scopedResponse: Promise<void>;
let releaseScope: () => void;

function deferScope() {
  scopedResponse = new Promise<void>((resolve) => {
    releaseScope = resolve;
  });
}

export const ChooseDuringRestore: Story = {
  beforeEach: deferScope,
  args: {
    ...Restore.args,
    historyNavigation: {
      open: fn(),
      restoreKey: "month",
      restore: {
        view,
        yearly: false,
        period: "2025-12",
        offset: 340,
        lookback: "1Y",
      },
    },
    loadHistory: async (request) => {
      if (request.data.expenseScope && request.data.before === "2026-01")
        await scopedResponse;
      return loadWithPriorMonths(request);
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByRole("region", {
        name: "Monthly History",
      }),
    );
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await userEvent.selectOptions(picker, "2026-01");
    await userEvent.tab();
    releaseScope();
    await within(picker).findByRole("option", { name: "December 2025" });
    await expect(picker).toHaveValue("2026-01");
    await expect(picker).not.toHaveFocus();
    // AG Charts clears its own live status after React updates the picker.
    await waitFor(() =>
      expect(card.getByRole("status")).toHaveTextContent("January 2026"),
    );
  },
};

let offline: boolean;
export const RetryRestore: Story = {
  beforeEach: () => {
    offline = true;
  },
  args: {
    ...Restore.args,
    loadHistory: async (request) => {
      if (offline && request.data.expenseScope && request.data.annualReport)
        throw new Error("offline");
      return loadWithPriorMonths(request);
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByRole("region", {
        name: "Yearly History",
      }),
    );
    const retry = await card.findByRole("button", { name: "Retry" });
    offline = false;
    await userEvent.click(retry);
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await within(picker).findByRole("option", { name: /2025/ });
    await expect(picker).toHaveValue("2025");
    await expect(picker).toHaveFocus();
  },
};

export const InterruptedRestore: Story = {
  beforeEach: deferScope,
  args: {
    historyNavigation: {
      open: fn(),
      discard: fn(),
      restoreKey: "source",
      restore: {
        view: { metric: "expenses", scope: "group:food" },
        yearly: false,
        period: "2026-01",
        offset: 215,
      },
    },
    loadHistory: async (request) => {
      if (request.data.expenseScope && !request.data.before)
        await scopedResponse;
      return loadWithPriorMonths(request);
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = within(
      await canvas.findByRole("region", { name: "Monthly History" }),
    );
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const show = await canvas.findByRole("button", {
      name: "Show History · Food",
    });
    await card.findByRole("status");
    show.scrollIntoView({ block: "center" });
    await userEvent.click(show);
    await expect(args.historyNavigation!.discard).toHaveBeenCalled();
    const heading = card.getByRole("heading", { name: "History" });
    await expect(heading).toHaveFocus();
    releaseScope();
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await expect(
      card.getByRole("group", { name: "Expenses / Food" }),
    ).toBeVisible();
    await expect(heading).toHaveFocus();
    await expect(picker).toHaveValue("");
  },
};

export const AccountDetails: Story = {
  args: {
    historyNavigation: { open: fn() },
    loadHistory: async (request) => {
      const batch = await loadWithPriorMonths(request);
      return {
        ...batch,
        points: batch.points.map((point, i) => ({
          ...point,
          netWorth: [-100, 0, 100][i] ?? 0,
        })),
        scopeSelection: {
          ...batch.scopeSelection,
          netWorth: request.data.netWorthScope ?? "total",
          gainsLosses: request.data.gainLossScope ?? "total",
        },
        scopeOptions: {
          ...batch.scopeOptions,
          netWorth: [
            { kind: "account", value: "account:checking", label: "Checking" },
          ],
          gainsLosses: [
            {
              kind: "gainLoss",
              value: "gain-loss-account:investment",
              accountId: "investment",
              label: "Brokerage",
            },
          ],
        },
      };
    },
  },
  play: async ({ canvasElement, args }) => {
    const region = await within(canvasElement).findByRole("region", {
      name: "Monthly History",
    });
    const card = within(region);
    const search = card.getByRole("textbox", { name: "Metric" });
    const picker = () =>
      card.findByRole("combobox", { name: "Explore Period" });
    const choose = async (name: string) => {
      await userEvent.click(search);
      await userEvent.clear(search);
      await userEvent.type(search, name);
      await userEvent.click(await card.findByRole("option", { name }));
    };
    await userEvent.selectOptions(await picker(), "2026-01");
    await expect(
      card.queryByRole("button", { name: /Ledger|Reconciliation/ }),
    ).toBeNull();
    await choose("Checking");
    const dates = await picker();
    region.scrollIntoView({ block: "center" });
    await waitFor(async () => {
      const target = region.querySelector<HTMLElement>(
        ".ag-charts-series-area",
      )!;
      const box = target.getBoundingClientRect();
      const coords = {
        clientX: box.left + (box.width * 58) / 90,
        clientY: box.top + box.height / 2,
      };
      await userEvent.pointer({ target, coords, keys: "[MouseLeft]" });
      expect(dates).toHaveValue("2026-02");
    });
    await expect(card.getByRole("status")).toHaveTextContent(
      /Checking.*February 2026.*Closing Balance.*Feb 28, 2026.*0\.00/,
    );
    await userEvent.click(card.getByRole("button", { name: "Account Ledger" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.objectContaining({ period: "2026-02" }),
      { kind: "ledger", accountId: "checking" },
    );
    await choose("Brokerage");
    await userEvent.selectOptions(await picker(), "2026-03");
    await userEvent.click(
      card.getByRole("button", { name: "Gain/Loss Reconciliation" }),
    );
    await expect(args.historyNavigation!.open).toHaveBeenLastCalledWith(
      expect.objectContaining({ period: "months_2026-03-01_2026-03-27" }),
      { kind: "reconciliation", accountId: "investment" },
    );
  },
};
