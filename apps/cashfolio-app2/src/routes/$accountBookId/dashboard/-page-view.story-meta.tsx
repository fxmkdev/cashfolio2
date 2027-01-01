import type { Meta } from "@storybook/react-vite";
import { fn, userEvent, within } from "storybook/test";
import { DEFAULT_PERIOD_VALUE } from "@/shared/reporting/period";
import { ReportPageView } from "./-page-view";
import {
  STORYBOOK_ACCOUNT_BOOK_ID,
  baseOverview,
  clearReportStorySessionStorage,
} from "./-page-view.story-fixtures";

export const reportPageStoryMeta = {
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: ReportPageView,
  decorators: [
    (Story, context) => {
      clearReportStorySessionStorage(
        context.args.accountBookId ?? STORYBOOK_ACCOUNT_BOOK_ID,
      );

      return <Story />;
    },
  ],
  args: {
    accountBookId: STORYBOOK_ACCOUNT_BOOK_ID,
    overview: baseOverview,
    selectedPeriodValue: DEFAULT_PERIOD_VALUE,
    onPeriodChange: fn(),
    historyNavigation: { open: fn() },
    onBreakdownAccountDoubleClick: fn(),
    onGainLossUnitAccountDoubleClick: fn(),
  },
} satisfies Meta<typeof ReportPageView>;

export async function chooseComparison(
  canvasElement: HTMLElement,
  name:
    | "No Comparison"
    | "Previous Period"
    | "Historical Average"
    | "Same Period Last Year"
    | "Select Another Period",
) {
  await userEvent.click(
    within(canvasElement).getByRole("button", { name: "Compare With" }),
  );
  await userEvent.click(
    await within(
      await within(canvasElement).findByTestId("comparison-choices"),
    ).findByRole("button", {
      name,
    }),
  );
}
