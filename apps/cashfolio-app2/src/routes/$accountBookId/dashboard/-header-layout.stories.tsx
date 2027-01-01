import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AccountBookShell } from "../-account-book-shell";
import { ReportPageView, type ReportPageViewProps } from "./-page-view";
import {
  baseOverview,
  clearReportStorySessionStorage,
  deriveOverviewFromSelectedPeriodValue,
  STORYBOOK_ACCOUNT_BOOK_ID,
} from "./-page-view.story-fixtures";
import { buildNetWorthReconciliationModel } from "./-net-worth/-net-worth-reconciliation";
import { historyBatch, monthlyActuals } from "./-history/card.story-fixtures";
import { priorWindows } from "./-history/yearly-history";
import {
  checkReverseTab,
  checkLandscapeOptions,
} from "./-header-layout.story-helpers";

function ReportInAccountBookShell(props: ReportPageViewProps) {
  const [period, setPeriod] = useState(props.selectedPeriodValue);
  return (
    <AccountBookShell
      accountBookId={STORYBOOK_ACCOUNT_BOOK_ID}
      accountBooks={[{ id: STORYBOOK_ACCOUNT_BOOK_ID, name: "Storybook Book" }]}
      userSecurityUrl={null}
      canAccessAdmin={false}
      currentHref={`/${STORYBOOK_ACCOUNT_BOOK_ID}/dashboard`}
      pathname={`/${STORYBOOK_ACCOUNT_BOOK_ID}/dashboard`}
      appVersion="storybook"
      userProfile={{
        displayName: "Storybook User",
        avatarUrl: null,
        initials: "SU",
      }}
      accountsLinkSearch={{ tab: "BALANCE", mode: "active" }}
      periodLinkSearch={{ period }}
    >
      <ReportPageView
        {...props}
        overview={
          period === props.selectedPeriodValue
            ? props.overview
            : deriveOverviewFromSelectedPeriodValue(period)
        }
        selectedPeriodValue={period}
        onPeriodChange={(nextPeriod) => {
          setPeriod(nextPeriod);
          props.onPeriodChange(nextPeriod);
        }}
      />
    </AccountBookShell>
  );
}

const meta = {
  title: "Screens/Dashboard/Header",
  component: ReportPageView,
  render: (args) => <ReportInAccountBookShell {...args} />,
  loaders: [
    () => {
      clearReportStorySessionStorage(STORYBOOK_ACCOUNT_BOOK_ID);
      return {};
    },
  ],
  parameters: {
    docs: {
      description: {
        component:
          "Light/Dark variants and any explicit colorScheme parameter override the Theme toolbar for repeatable visual comparison.",
      },
    },
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: `/${STORYBOOK_ACCOUNT_BOOK_ID}/dashboard` },
    colorScheme: "light",
  },
  args: {
    accountBookId: STORYBOOK_ACCOUNT_BOOK_ID,
    overview: baseOverview,
    selectedPeriodValue: baseOverview.selectedPeriodValue,
    netWorthReconciliation: buildNetWorthReconciliationModel({
      baselineNetWorth: 230_000,
      baselineSource: "previous-period",
      currentNetWorth: 245_000,
      totalReturn: baseOverview.stats.totalReturn,
    }),
    onPeriodChange: fn(),
    onBreakdownAccountDoubleClick: fn(),
    onGainLossUnitAccountDoubleClick: fn(),
  },
} satisfies Meta<typeof ReportPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

const checkLayout: NonNullable<Story["play"]> = async ({
  canvasElement,
  args,
}) => {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  const heading = await canvas.findByRole("heading", { name: "February 2026" });
  const shell = heading.closest<HTMLElement>(".cf-page-shell")!;
  const header = heading.closest("header")!;
  const picker = within(heading).getByRole("button");
  const previous = canvas.getByRole("button", { name: "Previous Period" });
  const next = canvas.getByRole("button", { name: "Next Period" });
  const view = canvas.queryByRole("button", { name: "View" });
  const grouping = () =>
    canvas.getByRole("combobox", { name: "Group Accounts By" });
  const flow = canvas.getByTestId("flow-of-funds");
  const analysis = canvas.getByTestId("period-analysis-section");

  await waitFor(() => {
    const headerRect = header.getBoundingClientRect();
    for (const control of [previous, picker, next, view ?? grouping()]) {
      const rect = control.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(headerRect.top - 1);
      expect(rect.bottom).toBeLessThanOrEqual(headerRect.bottom + 1);
      expect(rect.top).toBeCloseTo(picker.getBoundingClientRect().top, 0);
    }
    expect(
      canvas
        .getByTestId("period-net-worth-reconciliation-warning")
        .getBoundingClientRect().top - headerRect.bottom,
    ).toBeGreaterThanOrEqual(16);
    expect(analysis.parentElement?.lastElementChild).toBe(flow);
    expect(flow.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      analysis.getBoundingClientRect().bottom,
    );
    expect(flow.getBoundingClientRect().width).toBeCloseTo(
      shell.getBoundingClientRect().width,
      0,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      window.innerWidth,
    );
    expect(next.getBoundingClientRect().right).toBeLessThan(
      (view ?? grouping()).getBoundingClientRect().left,
    );
  });

  if (view) await userEvent.click(view);
  await canvas.findByRole("combobox", { name: "Group Accounts By" });
  for (const value of ["Asset Class", "Account Structure"]) {
    await userEvent.click(grouping());
    await userEvent.click(await body.findByRole("option", { name: value }));
    await expect(grouping()).toHaveValue(value);
  }
  if (view) await userEvent.keyboard("{Escape}");

  flow.scrollIntoView();
  await waitFor(() => {
    expect(window.scrollY).toBeGreaterThan(0);
    expect(header.getBoundingClientRect().top).toBeCloseTo(
      window.innerWidth < 768 ? 56 : 0,
      0,
    );
  });
  picker.focus();
  await userEvent.keyboard("{Enter}");
  await waitFor(() =>
    expect(body.getByTestId("period-quick-picks")).toBeVisible(),
  );
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(picker).toHaveFocus());
  const offset = flow.getBoundingClientRect().top;
  await userEvent.click(next);
  await expect(
    await canvas.findByRole("heading", { name: "March 2026" }),
  ).toBeVisible();
  await expect(args.onPeriodChange).toHaveBeenCalledWith("2026-03");
  await waitFor(() =>
    expect(
      canvas.getByTestId("flow-of-funds").getBoundingClientRect().top,
    ).toBeCloseTo(offset, 0),
  );
  window.scrollTo(0, 0);
  if (view) await userEvent.click(view);
  await waitFor(() => expect(grouping()).toHaveValue("Account Structure"));
  if (view) await userEvent.keyboard("{Escape}");
};

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const GermanRolling: Story = {
  name: "German Monthly Average",
  tags: ["regression", "!autodocs"],
  globals: { language: "de", locale: "de-DE" },
  args: {
    selectedPeriodValue: "12m-2026-11",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("12m-2026-02"),
      selectedPeriodValue: "12m-2026-11",
      selectedPeriodLabel: "Dez. 2025 – Nov. 2026",
      selectedMonth: 10,
      maxDate: "2026-12-31",
      periodDateRange: { from: "2025-12-01", to: "2026-11-30" },
    },
  },
  loaders: [
    () => {
      sessionStorage.setItem(
        "cashfolio:reportPageState:" + STORYBOOK_ACCOUNT_BOOK_ID,
        JSON.stringify({
          showAs: { rolling: "monthlyAverage" },
          comparison: "previous",
        }),
      );
      return {};
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picker = canvas.getByTestId("period-picker-trigger");
    const toolbar = picker.closest("header")!;
    const unit = canvas.getByRole("combobox", { name: "Anzeigen als" });
    await waitFor(() => expect(unit).toHaveValue("Monatsdurchschnitt"));
    const assertFits = () => {
      expect(toolbar.scrollWidth).toBeLessThanOrEqual(toolbar.clientWidth);
      expect(picker.getBoundingClientRect().height).toBeLessThanOrEqual(38);
      for (const control of within(toolbar).getAllByRole("combobox")) {
        expect(control.scrollWidth).toBeLessThanOrEqual(
          control.clientWidth + 1,
        );
        expect(control.getBoundingClientRect().top).toBeCloseTo(
          picker.getBoundingClientRect().top,
          0,
        );
      }
    };
    assertFits();
    await userEvent.click(
      canvas.getByRole("button", { name: "Seitenleiste einklappen" }),
    );
    await waitFor(() =>
      expect(toolbar.clientWidth).toBeGreaterThan(window.innerWidth - 150),
    );
    assertFits();
  },
};

export const ReportPosition: Story = {
  name: "History and Scroll Position",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "12m-2026-02",
    overview: deriveOverviewFromSelectedPeriodValue("12m-2026-02"),
    loadHistory: async ({ data }) => {
      if (!data.comparisonPeriod) return monthlyActuals(data);
      const periods = priorWindows(
        deriveOverviewFromSelectedPeriodValue(data.comparisonPeriod),
      );
      return {
        ...historyBatch,
        points: periods.map(({ periodValue, to }) => ({
          ...historyBatch.points[0],
          periodValue,
          periodEndDate: to,
        })),
      };
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const picker = canvas.getByTestId("period-picker-trigger");
    const history = () =>
      canvas.getByRole("region", { name: /^(Monthly|Yearly) History$/ });
    const expenses = canvas.getByRole("heading", {
      name: "Expenses Breakdown",
    });
    const choose = async (name: string) => {
      await userEvent.click(picker);
      await userEvent.click(await body.findByRole("button", { name }));
    };
    await within(history()).findByText("Total");
    window.scrollBy(0, expenses.getBoundingClientRect().top - 96);
    await choose("Last Month");
    await waitFor(() => {
      expect(within(history()).getByText("Feb 2026")).toBeVisible();
      expect(
        Math.abs(expenses.getBoundingClientRect().top - 96),
      ).toBeLessThanOrEqual(1);
    });
    await choose("Last 12 Months");
    await waitFor(() => {
      expect(within(history()).getByText("Yearly")).toBeVisible();
      expect(
        Math.abs(expenses.getBoundingClientRect().top - 96),
      ).toBeLessThanOrEqual(1);
    });
    await userEvent.click(within(history()).getByText("Yearly"));
    const yearly = await canvas.findByRole("region", {
      name: "Yearly History",
    });
    await within(yearly).findByText("Total");
    yearly.scrollIntoView();
    await choose("Last Month");
    await expect(history()).toHaveAccessibleName("Yearly History");
    await waitFor(() => {
      expect(within(history()).getByText("Feb 2026")).toBeVisible();
      expect(
        Math.abs(history().getBoundingClientRect().top),
      ).toBeLessThanOrEqual(1);
    });

    // A chart peeking out below the summary is not the reader's anchor.
    window.scrollTo(0, 64);
    await choose("Last 12 Months");
    await waitFor(() => {
      expect(within(history()).getByText("Yearly")).toBeVisible();
      expect(
        canvas.getByTestId("period-stat-card-expenses").getBoundingClientRect()
          .top,
      ).toBeGreaterThan(0);
    });
  },
};

export const ResizeWithViewOpen: Story = {
  name: "Widen With View Open",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picker = canvas.getByTestId("period-picker-trigger");
    const shell = picker.closest<HTMLElement>(".cf-page-shell")!;
    shell.style.width = "45rem";
    const view = await canvas.findByRole("button", { name: "View" });
    await userEvent.click(view);
    await canvas.findByRole("dialog", { name: "View" });
    shell.style.removeProperty("width");
    await waitFor(() => expect(view).toHaveAttribute("aria-expanded", "false"));
    picker.focus();
    await userEvent.tab();
    await expect(
      canvas.getByRole("button", { name: "Next Period" }),
    ).toHaveFocus();
  },
};

export const Desktop: Story = {
  ...Default,
  name: "Desktop Interaction Test",
  tags: ["regression", "!autodocs"],
  play: checkLayout,
};
export const ShortDesktopView: Story = {
  globals: { viewport: { value: "cashfolioShortDesktop", isRotated: false } },
  parameters: {
    viewport: {
      options: {
        cashfolioShortDesktop: {
          name: "Cashfolio short desktop",
          styles: { width: "1280px", height: "600px" },
        },
      },
    },
  },
  name: "Short Desktop Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ShortDesktop: Story = {
  ...ShortDesktopView,
  name: "Short Desktop Interaction Test",
  tags: ["regression", "!autodocs"],
  play: checkLayout,
};

export const ReverseTab: Story = {
  ...ShortDesktopView,
  name: "Reverse Tab Below Pinned Header",
  tags: ["regression", "!autodocs"],
  play: ({ canvasElement }) => checkReverseTab(canvasElement),
};

export const ShortLandscape: Story = {
  ...GermanRolling,
  name: "View in Phone Landscape",
  globals: {
    ...GermanRolling.globals,
    viewport: { value: "phoneLandscape", isRotated: false },
  },
  parameters: {
    viewport: {
      options: {
        phoneLandscape: {
          name: "Short Landscape",
          styles: { width: "568px", height: "260px" },
        },
      },
    },
  },
  play: ({ canvasElement }) => checkLandscapeOptions(canvasElement),
};
export const MobileView: Story = {
  globals: { viewport: { value: "cashfolioMobile", isRotated: false } },
  name: "Mobile Playground",
  tags: ["!regression"],
  play: undefined,
};

export const Mobile: Story = {
  ...MobileView,
  name: "Mobile Interaction Test",
  tags: ["regression", "!autodocs"],
  play: checkLayout,
};
