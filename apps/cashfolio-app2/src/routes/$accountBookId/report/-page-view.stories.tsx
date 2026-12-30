import type { StoryObj } from "@storybook/react-vite";
import { Box, Text } from "@mantine/core";
import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import {
  formatMonthPeriodValue,
  DEFAULT_PERIOD_VALUE,
} from "@/shared/reporting/period";
import { ReportPageView } from "./-page-view";
import {
  STORYBOOK_ACCOUNT_BOOK_ID,
  baseOverview,
  deriveOverviewFromSelectedPeriodValue,
} from "./-page-view.story-fixtures";
import { reportPageStoryMeta } from "./-page-view.story-meta";

const meta = { ...reportPageStoryMeta, title: "Screens/Report/Overview" };
export default meta;
type Story = StoryObj<typeof meta>;

function PeriodRouteSmokeHarness() {
  const [selectedPeriodValue, setSelectedPeriodValue] =
    useState<string>(DEFAULT_PERIOD_VALUE);
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  return (
    <Box>
      <ReportPageView
        accountBookId={STORYBOOK_ACCOUNT_BOOK_ID}
        overview={deriveOverviewFromSelectedPeriodValue(selectedPeriodValue)}
        selectedPeriodValue={selectedPeriodValue}
        onPeriodChange={setSelectedPeriodValue}
        onBreakdownAccountDoubleClick={() => undefined}
        onGainLossUnitAccountDoubleClick={() => undefined}
      />
      <Text data-testid="router-path">{pathname}</Text>
      <Text data-testid="selected-period">{selectedPeriodValue}</Text>
    </Box>
  );
}

export const GermanReport: Story = {
  name: "German Report Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: { language: "de", locale: "en-CH" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", {
        name: "Beitrag zum Gesamtergebnis",
      }),
    ).toBeVisible();
    await expect(
      canvas.getByTestId("period-stat-card-netWorth"),
    ).toHaveTextContent("Nettovermögen");
    await expect(
      canvas.getByRole("radiogroup", { name: "Art der Aufschlüsselung" }),
    ).toBeVisible();
  },
};
export const HappyPath: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = await canvas.findByRole(
      "heading",
      { name: "February 2026" },
      { timeout: 10000 },
    );
    await expect(heading).toBeInTheDocument();
    const analysisSection = await canvas.findByTestId(
      "period-analysis-section",
    );
    await expect(analysisSection).toBeInTheDocument();
    await expect(
      within(analysisSection).getByRole("heading", {
        name: "Contribution to Total Return",
      }),
    ).toBeInTheDocument();
    await expect(
      within(analysisSection).getByRole("heading", {
        name: "Expenses Breakdown",
      }),
    ).toBeInTheDocument();
    await expect(
      within(analysisSection).getByRole("heading", {
        name: "Assets Allocation",
      }),
    ).toBeInTheDocument();
    await expect(
      within(analysisSection).getByRole("heading", {
        name: "Gains/Losses Breakdown",
      }),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("Total Income")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Total Expenses")).not.toBeInTheDocument();
    const savingsCard = await canvas.findByTestId("period-stat-card-savings");
    await expect(within(savingsCard).getByText("31.3%")).toBeInTheDocument();
    await expect(canvas.getByRole("radio", { name: "Expenses" })).toBeChecked();
    await expect(canvas.getByText("Gain")).toBeInTheDocument();
  },
};

export const ZeroIncomeSavingsRate: Story = {
  args: {
    overview: {
      ...baseOverview,
      stats: {
        ...baseOverview.stats,
        income: 0,
        savings: 0,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const savingsCard = await canvas.findByTestId("period-stat-card-savings");
    await expect(within(savingsCard).getByText("—")).toBeInTheDocument();
  },
};

export const HeaderActionLayoutSmoke: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("period-top-section")).toBeNull();
    await expect(
      canvas.getByTestId("period-picker-trigger"),
    ).toBeInTheDocument();
    const analysisSection = await canvas.findByTestId(
      "period-analysis-section",
    );
    await expect(
      within(analysisSection).getByRole("heading", {
        name: "Expenses Breakdown",
      }),
    ).toBeInTheDocument();
  },
  name: "Header Action Layout Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const NoExpenseData: Story = {
  args: {
    overview: {
      ...baseOverview,
      expenseBreakdown: {
        totalAmount: 0,
        hasHiddenAmountDiscrepancy: false,
        hiddenAmountDiscrepancyNodeIds: [],
        items: [],
        hierarchy: [],
      },
      incomeBreakdown: baseOverview.incomeBreakdown,
      stats: {
        ...baseOverview.stats,
        expenses: 0,
        savings: baseOverview.stats.income,
        totalReturn: baseOverview.stats.income + baseOverview.stats.gainsLosses,
      },
    },
  },
};

export const LossesKpiLabel: Story = {
  args: {
    overview: {
      ...baseOverview,
      stats: {
        ...baseOverview.stats,
        totalReturn: 800,
        gainsLosses: -1700,
        explicitGainLoss: -1200,
        realizedGainLoss: -1500,
        unrealizedGainLoss: -200,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Loss")).toBeInTheDocument();
    await expect(canvas.queryByText("Gain")).not.toBeInTheDocument();
  },
};

export const FullyConvertible: Story = {
  args: {
    overview: {
      ...baseOverview,
      skippedBookingsCount: 0,
      convertedBookingsCount: baseOverview.bookingsCount,
    },
  },
};

export const RollingReport: Story = {
  parameters: { router: { initialPath: "/storybook-book/report" } },
  render: () => <PeriodRouteSmokeHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await userEvent.click(
      await screen.findByRole("radio", { name: "12 Months" }),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      DEFAULT_PERIOD_VALUE,
    );
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "February 2026",
    );
    await waitFor(() => expect(screen.getByText("Preview")).toBeVisible());
    const picker = await screen.findByTestId("period-month-picker");
    const month = (name: string) =>
      within(picker).getByRole("button", { name });
    await expect(month("March 2025")).toHaveAttribute("data-first-in-range");
    await expect(month("February 2026")).toHaveAttribute("data-last-in-range");
    await expect(picker.querySelectorAll("[data-in-range]")).toHaveLength(10);
    await expect(month("March 2026")).toBeDisabled();
    await expect(month("December 2026")).toBeDisabled();
    await userEvent.hover(month("March 2025"));
    await expect(screen.getByText("Apr 2024 – Mar 2025")).toBeVisible();
    await expect(
      screen.getByLabelText("Range starts before the visible years"),
    ).toBeVisible();
    await expect(month("January 2025")).toHaveAttribute("data-in-range");
    await expect(month("March 2025")).toHaveAttribute("data-last-in-range");
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      DEFAULT_PERIOD_VALUE,
    );
    await userEvent.unhover(month("March 2025"));
    await expect(month("February 2026")).toHaveAttribute("data-last-in-range");
    await userEvent.click(month("January 2026"));
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      "12m-2026-01",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      "12m-2025-12",
    );
  },
};

export const NoCompletedMonths: Story = {
  args: {
    selectedPeriodValue: "12m-2026-02",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("12m-2026-02"),
      minBookingDate: "2026-03-15T00:00:00.000Z",
      selectedPeriodLabel: null,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No completed months yet.")).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "12 Months" }),
    ).toBeVisible();
    await expect(canvas.queryByTestId("period-analysis-section")).toBeNull();
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(screen.queryByTestId("period-month-picker")).toBeNull();
    await userEvent.click(await screen.findByRole("radio", { name: "Month" }));
    await waitFor(() =>
      expect(screen.getByTestId("period-month-picker")).toBeVisible(),
    );
    await expect(
      within(screen.getByTestId("period-month-picker")).getByRole("button", {
        name: /Mar/,
      }),
    ).toBeEnabled();
    await userEvent.click(screen.getByRole("radio", { name: "12 Months" }));
    await waitFor(() =>
      expect(
        within(screen.getByRole("dialog")).getByText(
          "No completed months yet.",
        ),
      ).toBeVisible(),
    );
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(
      canvas.getByRole("button", { name: "Previous Period" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Next Period" }),
    ).toBeDisabled();
  },
};

export const NoCompletedMonthsGerman: Story = {
  ...NoCompletedMonths,
  globals: { language: "de" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "12 Monate" }),
    ).toBeVisible();
    await expect(canvas.getByTestId("period-picker-trigger")).toHaveTextContent(
      "12 Monate",
    );
  },
};

export const RouteSmoke: Story = {
  parameters: {
    router: {
      initialPath: "/storybook-book/report",
    },
  },
  render: () => <PeriodRouteSmokeHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("period-picker-trigger"));

    const yearModeOption = await screen.findByRole("radio", { name: "Year" });
    await userEvent.click(yearModeOption);
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      DEFAULT_PERIOD_VALUE,
    );
    await userEvent.click(
      within(await screen.findByTestId("period-year-picker")).getByRole(
        "button",
        { name: "2026" },
      ),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      "2026",
    );
    await expect(
      canvas.getByRole("button", { name: "Next Period" }),
    ).toBeDisabled();

    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      "2025",
    );

    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    const yearPicker = await screen.findByTestId("period-year-picker");
    await userEvent.click(
      within(yearPicker).getByRole("button", { name: "2024" }),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      "2024",
    );

    await userEvent.click(canvas.getByTestId("period-picker-trigger"));

    const monthModeOption = await screen.findByRole("radio", {
      name: "Month",
    });
    await userEvent.click(monthModeOption);
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      /^2024$/,
    );

    const monthPicker = await screen.findByTestId("period-month-picker");
    await userEvent.click(
      within(monthPicker).getByRole("button", { name: /Nov/i }),
    );
    await expect(canvas.getByTestId("selected-period")).toHaveTextContent(
      formatMonthPeriodValue(2024, 10),
    );
    await expect(canvas.getByTestId("router-path")).toHaveTextContent(
      "/storybook-book/report",
    );
  },
  name: "Route Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};
