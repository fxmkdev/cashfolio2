import buttonStyles from "@mantine/core/styles/Button.css?inline";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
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

async function free(element: HTMLElement) {
  const body = within(element.ownerDocument.body);
  await userEvent.click(within(element).getByTestId("period-picker-trigger"));
  await userEvent.click(
    await body.findByRole("button", { name: "Select Another Period" }),
  );
  return body;
}
export const RollingKeyboard: Story = {
  ...englishInteraction,
  name: "Rolling Keyboard Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { initialPeriod: "12m-2026-06", onPeriodChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = await free(canvasElement);
    const month = (name: string) => body.getByRole("button", { name });
    await expect(month("July 2025")).toHaveAttribute("aria-pressed", "true");
    await expect(month("November 2026")).toBeDisabled();
    month("June 2026").focus();
    await userEvent.keyboard("{Enter}");
    month("December 2025").focus();
    await userEvent.keyboard("{Enter}");
    await expect(body.getByText("7 months")).toBeVisible();
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(month("Apply"));
    await waitFor(() =>
      expect(canvas.getByTestId("period-picker-trigger")).toHaveFocus(),
    );
    await expect(args.onPeriodChange).toHaveBeenCalledWith(
      "months_2025-12-01_2026-06-30",
    );
    await userEvent.click(month("Previous Period"));
    await expect(args.onPeriodChange).toHaveBeenLastCalledWith(
      "months_2025-05-01_2025-11-30",
    );
  },
};
export const RollingTouch: Story = {
  ...englishInteraction,
  name: "Touch Range Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: {
    ...englishInteraction.globals,
    viewport: { value: "cashfolioMobile", isRotated: false },
  },
  play: async ({ canvasElement, args }) => {
    const body = await free(canvasElement);
    for (const name of ["April 2025", "June 2025", "Apply"]) {
      await userEvent.pointer([
        { keys: "[TouchA>]", target: body.getByRole("button", { name }) },
        { keys: "[/TouchA]" },
      ]);
    }
    await expect(args.onPeriodChange).toHaveBeenCalledWith(
      "months_2025-04-01_2025-06-30",
    );
  },
};
export const BrowseWithoutLoading: Story = {
  ...englishInteraction,
  name: "Cancel Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = await free(canvasElement);
    await userEvent.click(body.getByRole("button", { name: "April 2025" }));
    body.getByRole("button", { name: "Quick Picks" }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(
      body.getByRole("button", { name: "Select Another Period" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        within(canvasElement).getByTestId("period-picker-trigger"),
      ).toHaveFocus(),
    );
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await free(canvasElement);
    await expect(
      within(body.getByTestId("period-month-picker")).getByRole("button", {
        name: "May 2026",
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(body.getByRole("button", { name: "Cancel" }));
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};
export const RollingGerman: Story = {
  globals: { language: "de", locale: "de-CH" },
  name: "German Dates Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByTestId("period-picker-trigger"),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Anderen Zeitraum wählen" }),
    );
    await userEvent.click(body.getByRole("button", { name: "Mai 2025" }));
    await userEvent.click(body.getByRole("button", { name: "Anwenden" }));
    await expect(args.onPeriodChange).toHaveBeenCalledWith("2025-05");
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
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-04");
    await userEvent.click(canvas.getByRole("button", { name: "Next Period" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-05");
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    await userEvent.click(body.getByRole("radio", { name: "Years" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2026-05");
    await userEvent.click(
      within(await body.findByTestId("period-year-picker")).getByRole(
        "button",
        {
          name: /^2025$/,
        },
      ),
    );
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(canvas.getByRole("status")).toHaveTextContent(/^2025$/);
    await waitFor(() =>
      expect(body.queryByTestId("period-year-picker")).not.toBeInTheDocument(),
    );
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    await userEvent.click(body.getByRole("radio", { name: "Months" }));
    await expect(canvas.getByRole("status")).toHaveTextContent(/^2025$/);
    await userEvent.click(
      within(await body.findByTestId("period-month-picker")).getByRole(
        "button",
        {
          name: "November 2025",
        },
      ),
    );
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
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
    await userEvent.click(
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    await userEvent.click(body.getByRole("radio", { name: "Years" }));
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
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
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
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    await userEvent.click(
      within(await body.findByTestId("period-month-picker")).getByRole(
        "button",
        {
          name: "September 2026",
        },
      ),
    );
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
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
  args: {
    initialPeriod: "5y-2025",
    bookStart: new Date("2023-07-15"),
    onPeriodChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "Period Totals · 2024–2025",
    );
    await expect(
      canvas.getByRole("button", { name: "Previous Period" }),
    ).toBeDisabled();
    const body = await free(canvasElement);
    await userEvent.click(body.getByRole("button", { name: "2026" }));
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(args.onPeriodChange).toHaveBeenCalledWith("2026");
  },
};
export const PinnedTransactions: Story = {
  ...PinnedLedger,
  args: { ...PinnedLedger.args, transactions: true, onPeriodChange: fn() },
};
