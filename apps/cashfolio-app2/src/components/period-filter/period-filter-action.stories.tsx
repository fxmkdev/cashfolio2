import buttonStyles from "@mantine/core/styles/Button.css?inline";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { PeriodFilterExample } from "./period-filter-action.story-harness";

const meta = {
  title: "Components/Controls/Period Filter",
  parameters: {
    docs: {
      description: {
        component:
          "Shared period-selection action for Ledger and Transactions. The supplied availability and selected period determine navigation, empty, and out-of-range states. Screen-specific routing stays in the owner. Use Regional Format to change dates and Language to change the controls.",
      },
    },
  },
  tags: ["autodocs"],
  component: PeriodFilterExample,
  args: { initialPeriod: "2026-05", onPeriodChange: fn() },
} satisfies Meta<typeof PeriodFilterExample>;
export default meta;
type Story = StoryObj<typeof meta>;

const englishInteraction = {
  globals: { language: "en", locale: "en-US" },
  parameters: {
    docs: {
      description: {
        story:
          "This test pins Language to English and Regional Format to en-US so date and control labels match its assertions regardless of toolbar settings.",
      },
    },
  },
} satisfies Story;

export const RollingKeyboard: Story = {
  ...englishInteraction,
  name: "Rolling Keyboard Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { initialPeriod: "12m-2026-06", onPeriodChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByTestId("period-picker-trigger");
    await userEvent.click(trigger);
    const picker = within(await body.findByTestId("period-month-picker"));
    const month = (name: string) => picker.getByRole("button", { name });
    const left = month("January 2025").getBoundingClientRect();
    const right = month("January 2026").getBoundingClientRect();
    if (window.matchMedia("(max-width: 36em)").matches) {
      await expect(right.top).toBeGreaterThan(left.bottom);
      await expect(right.left).toBeCloseTo(left.left, 0);
    } else {
      await expect(right.left).toBeGreaterThan(left.right);
      await expect(right.top).toBeCloseTo(left.top, 0);
    }
    month("March 2025").focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(month("February 2025")).toHaveFocus();
    await expect(month("February 2025")).toHaveAttribute("data-last-in-range");
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
    await expect(args.onPeriodChange).toHaveBeenCalledWith("12m-2025-02");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(body.queryByTestId("period-month-picker")).toBeNull();
    await userEvent.click(trigger);
    const reopened = within(await body.findByTestId("period-month-picker"));
    await expect(
      reopened.getByRole("button", { name: "March 2024" }),
    ).toHaveAttribute("data-first-in-range");
    await expect(
      reopened.getByRole("button", { name: "February 2025" }),
    ).toHaveAttribute("data-last-in-range");
  },
};

export const RestoredCalendarPeriod: Story = {
  ...englishInteraction,
  name: "Restored Calendar Period Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    initialPeriod: "12m-2026-06",
    transactions: true,
    onPeriodChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByTestId("period-picker-trigger");
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("radio", { name: "12 Months" }),
    ).toBeChecked();

    // Simulate an external period change without a pointer-down outside the picker.
    await fireEvent.click(
      canvas.getByRole("button", { name: "Open August ledger period" }),
    );
    await expect(trigger).toHaveTextContent("August 2026");
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("radio", { name: "Month" }),
    ).toBeChecked();
    await expect(body.queryByRole("radio", { name: "12 Months" })).toBeNull();
    await expect(
      within(await body.findByTestId("period-month-picker")).getByRole(
        "button",
        { name: /Aug/ },
      ),
    ).toHaveAttribute("data-selected", "true");
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
  },
};

export const RollingTouch: Story = {
  ...englishInteraction,
  name: "Rolling Touch Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    initialPeriod: "12m-2026-06",
    transactions: true,
    onPeriodChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByTestId("period-picker-trigger");
    const tap = (name: string) =>
      userEvent.pointer({
        keys: "[TouchA]",
        target: body.getByRole("button", { name }),
      });
    await userEvent.click(trigger);
    await body.findByTestId("period-month-picker");
    await tap("May 2025");
    const dialog = body.getByRole("dialog");
    await waitFor(() => {
      const rect = dialog.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
      expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
    });
    await userEvent.click(body.getByRole("button", { name: "Cancel" }));
    await expect(body.queryByTestId("period-month-picker")).toBeNull();
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("button", { name: "June 2026" }),
    ).toHaveAttribute("data-last-in-range");
    await tap("July 2026");
    await userEvent.keyboard("{Escape}");
    await expect(body.queryByTestId("period-month-picker")).toBeNull();
    await userEvent.click(trigger);
    await tap("April 2025");
    await userEvent.click(canvas.getByRole("status"));
    await expect(body.queryByTestId("period-month-picker")).toBeNull();
    await userEvent.click(trigger);
    await userEvent.click(
      await body.findByRole("button", { name: "Previous Year" }),
    );
    await expect(
      body.getByRole("button", { name: "Previous Year" }),
    ).toBeDisabled();
    await tap("January 2024");
    const january = body.getByRole("button", { name: "January 2024" });
    await expect(january).toHaveAttribute("data-first-in-range");
    await expect(january).toHaveAttribute("data-last-in-range");
    await tap("April 2024");
    await expect(january).toHaveAttribute("data-first-in-range");
    await expect(
      body.getByRole("button", { name: "April 2024" }),
    ).toHaveAttribute("data-last-in-range");
    await expect(body.getByText(/Jan.*8.*Apr|8 Jan.*Apr/)).toBeVisible();
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await tap("Apply");
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
    await expect(args.onPeriodChange).toHaveBeenCalledWith("12m-2024-04");
    await expect(body.queryByTestId("period-month-picker")).toBeNull();
  },
};

export const RollingGerman: Story = {
  name: "Rolling German Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: { language: "de", locale: "en-US" },
  parameters: {
    docs: {
      description: {
        story:
          "This test pins Language to German and Regional Format to en-US to check that the month buttons and preview use English dates alongside German controls.",
      },
    },
  },
  args: { initialPeriod: "12m-2026-06" },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByTestId("period-picker-trigger"),
    );
    await expect(
      await body.findByRole("radio", { name: "12 Monate" }),
    ).toBeChecked();
    await waitFor(() =>
      expect(
        body.getByRole("button", { name: "Vorheriges Jahr" }),
      ).toBeVisible(),
    );
    const may = body.getByRole("button", { name: "May 2025" });
    await expect(may).toHaveTextContent("May");
    await userEvent.pointer({ keys: "[TouchA]", target: may });
    await expect(body.getByText("Vorschau")).toBeVisible();
    await expect(body.getByText("Jun 2024 – May 2025")).toBeVisible();
    await expect(body.getByRole("button", { name: "Anwenden" })).toBeEnabled();
    await userEvent.click(body.getByRole("button", { name: "Abbrechen" }));
  },
};

export const SwissGermanDates: Story = {
  name: "Swiss German Dates Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: { language: "en", locale: "de-CH" },
  parameters: {
    docs: {
      description: {
        story:
          "This test pins Language to English and Regional Format to de-CH to check that the mode reads “Month” and selecting March displays “März 2026”.",
      },
    },
  },
  args: { initialPeriod: "2026-10" },
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByTestId("period-picker-trigger");
    const body = within(canvasElement.ownerDocument.body);
    await expect(trigger).toHaveTextContent("Oktober 2026");
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("radio", { name: "Month" }),
    ).toBeChecked();
    await userEvent.click(body.getByRole("button", { name: /Mär/ }));
    await expect(trigger).toHaveTextContent("März 2026");
  },
};

export const BrowseWithoutLoading: Story = {
  ...englishInteraction,
  name: "Browse Without Loading Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { initialPeriod: "2026-05", onPeriodChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByTestId("period-picker-trigger");
    await userEvent.click(trigger);
    await userEvent.click(await body.findByRole("radio", { name: "Year" }));
    await expect(trigger).toHaveTextContent("May 2026");
    await userEvent.keyboard("{Escape}");
    await expect(body.queryByTestId("period-year-picker")).toBeNull();
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("radio", { name: "Month" }),
    ).toBeChecked();
    await userEvent.click(body.getByRole("radio", { name: "Year" }));
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(
      within(await body.findByTestId("period-year-picker")).getByRole(
        "button",
        { name: "2026" },
      ),
    );
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
    await expect(args.onPeriodChange).toHaveBeenCalledWith("2026");
    await expect(trigger).toHaveTextContent(/^2026$/);
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const FilteredLedgerView: Story = {
  render: (args) => (
    <>
      <PeriodFilterExample {...args} />
      {/* Route styles must also work when Mantine's CSS loads afterward. */}
      <style>{buttonStyles}</style>
    </>
  ),
  name: "Filtered Ledger Playground",
  tags: ["!regression"],
  play: undefined,
};

export const FilteredLedger: Story = {
  ...FilteredLedgerView,
  ...englishInteraction,
  name: "Filtered Ledger Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const picker = canvas.getByTestId("period-picker-trigger");
    const selector = picker.parentElement!;
    const initialWidth = selector.getBoundingClientRect().width;
    const expectStableWidth = () =>
      expect(selector.getBoundingClientRect().width).toBeCloseTo(
        initialWidth,
        1,
      );
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-04");
    await userEvent.click(canvas.getByRole("button", { name: "Next Period" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-05");
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(await body.findByRole("radio", { name: "Year" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-05");
    await expectStableWidth();
    await userEvent.click(
      within(await body.findByTestId("period-year-picker")).getByRole(
        "button",
        {
          name: /^2025$/,
        },
      ),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent(/^2025$/);
    await waitFor(() =>
      expect(body.queryByTestId("period-year-picker")).not.toBeInTheDocument(),
    );
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(await body.findByRole("radio", { name: "Month" }));
    await expect(canvas.getByRole("status")).toHaveTextContent(/^2025$/);
    await userEvent.click(
      within(await body.findByTestId("period-month-picker")).getByRole(
        "button",
        {
          name: /Nov/i,
        },
      ),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("2025-11");
    await waitFor(() =>
      expect(body.queryByTestId("period-month-picker")).not.toBeInTheDocument(),
    );
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(
      await body.findByRole("button", { name: "Clear Filter" }),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "No explicit period",
    );
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "All Periods",
    );
    await expectStableWidth();
  },
};

export const UnfilteredLedgerView: Story = {
  args: { initialPeriod: undefined },
  name: "Unfiltered Ledger Playground",
  tags: ["!regression"],
  play: undefined,
};

export const UnfilteredLedger: Story = {
  ...UnfilteredLedgerView,
  ...englishInteraction,
  name: "Unfiltered Ledger Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      canvas.getByRole("button", { name: "Previous Period" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Next Period" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(
      await body.findByRole("button", { name: "Clear Filter" }),
    ).toBeDisabled();
    await userEvent.click(body.getByRole("radio", { name: "Year" }));
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "No explicit period",
    );
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(
      within(await body.findByTestId("period-year-picker")).getByRole(
        "button",
        {
          name: /^2025$/,
        },
      ),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent(/^2025$/);
  },
};

export const TransactionsDefaultView: Story = {
  args: { initialPeriod: undefined, transactions: true },
  name: "Transactions Default Playground",
  tags: ["!regression"],
  play: undefined,
};

export const TransactionsDefault: Story = {
  ...TransactionsDefaultView,
  ...englishInteraction,
  name: "Transactions Default Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "October 2026",
    );
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "No explicit period",
    );
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await expect(
      canvas.getByRole("button", { name: "Next Period" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(
      body.queryByRole("button", { name: "Clear Filter" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(await body.findByTestId("period-month-picker")).getByRole(
        "button",
        {
          name: /Sep/i,
        },
      ),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-09");
    await waitFor(() =>
      expect(body.queryByTestId("period-month-picker")).not.toBeInTheDocument(),
    );
  },
};

export const UnavailableLedger: Story = {
  args: { available: false, initialPeriod: "2020-01" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Filtering unavailable")).toBeInTheDocument();
    await expect(
      canvas.queryByTestId("period-picker-trigger"),
    ).not.toBeInTheDocument();
    await expect(canvas.getByRole("status")).toHaveTextContent("2020-01");
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};

export const EmptyLedgerPeriodView: Story = {
  args: {
    initialPeriod: "2024-01",
    navigationMinDate: new Date("2024-03-10T00:00:00Z"),
  },
  name: "Empty Ledger Period Playground",
  tags: ["!regression"],
  play: undefined,
};

export const EmptyLedgerPeriod: Story = {
  ...EmptyLedgerPeriodView,
  ...englishInteraction,
  name: "Empty Ledger Period Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "January 2024",
    );
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await expect(
      canvas.getByRole("button", { name: "Previous Period" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Next Period" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2024-03");
  },
};

export const OutOfRangeLedgerView: Story = {
  args: { initialPeriod: "2020-01" },
  name: "Out Of Range Ledger Playground",
  tags: ["!regression"],
  play: undefined,
};

export const OutOfRangeLedger: Story = {
  ...OutOfRangeLedgerView,
  name: "Out Of Range Ledger Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("2024-01");
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
    await expect(args.onPeriodChange).toHaveBeenCalledWith("2024-01");
    await userEvent.click(
      canvas.getByRole("button", { name: "Open August ledger period" }),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-08");
  },
};

export const PinnedLedger: Story = {
  ...englishInteraction,
  tags: ["regression", "!autodocs"],
  args: {
    initialPeriod: "5y-2025",
    bookStart: new Date("2023-07-15"),
    onPeriodChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByTestId("period-picker-trigger");
    await expect(trigger).toHaveTextContent("Period Totals · 2024–2025");
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(args.onPeriodChange).toHaveBeenCalledWith("5y-2024");
    await expect(trigger).toHaveTextContent("Period Totals · 2024");
    await userEvent.click(canvas.getByRole("button", { name: "Next Period" }));
    await expect(args.onPeriodChange).toHaveBeenLastCalledWith("5y-2025");
    await expect(trigger).toHaveTextContent("Period Totals · 2024–2025");

    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(trigger);
    await userEvent.click(await body.findByRole("radio", { name: "Year" }));
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(2);
    await userEvent.click(
      within(await body.findByTestId("period-year-picker")).getByRole(
        "button",
        { name: "2026" },
      ),
    );
    await expect(args.onPeriodChange).toHaveBeenLastCalledWith("2026");
    await expect(trigger).toHaveTextContent(/^2026$/);
  },
};

export const PinnedTransactions: Story = {
  ...PinnedLedger,
  args: { ...PinnedLedger.args, transactions: true, onPeriodChange: fn() },
};
