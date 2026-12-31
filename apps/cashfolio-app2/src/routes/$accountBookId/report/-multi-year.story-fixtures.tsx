import { useState } from "react";
import { Button } from "@mantine/core";

import {
  parseMultiYearRequest,
  type YearSpan,
} from "@/shared/reporting/multi-year-period";
import { annualFixture } from "./-history/annual-history.test-support";

import { ReportPageView, type ReportPageViewProps } from "./-page-view";

export function groceries(
  span: YearSpan,
  years: number = span,
): ReportPageViewProps["overview"] {
  const { overview } = annualFixture(years, span);
  const food = {
    kind: "group" as const,
    id: "group:food",
    label: "Food",
    amount: 36000,
    children: [
      {
        kind: "account" as const,
        id: "account:groceries",
        label: "Groceries",
        amount: 36000,
        children: [],
      },
    ],
  };
  return {
    ...overview,
    referenceCurrency: "EUR",
    maxDate: "2026-07-15",
    selectedPeriodLabel:
      years === 0 ? null : years === 1 ? "2025" : overview.selectedPeriodLabel,
    minBookingDate:
      years < 2
        ? years
          ? "2024-07-15"
          : "2025-07-15"
        : overview.minBookingDate,
    expenseBreakdown: {
      ...overview.expenseBreakdown,
      totalAmount: 36000,
      hierarchy: [food],
      tableHierarchy: [food],
    },
    stats: { ...overview.stats, expenses: 36000, income: 38500 },
    historyScopeTotals: {
      expenses: { "group:food": 36000, "account:groceries": 36000 },
      income: {},
      cashFlow: {},
    },
    skippedBookingsCount: 0,
  };
}

export function Picker({
  args,
  short = false,
}: {
  args: ReportPageViewProps;
  short?: boolean;
}) {
  const [overview, setOverview] = useState(args.overview);
  const [detail, setDetail] = useState(false);
  if (detail) return <Button onClick={() => setDetail(false)}>Back</Button>;
  return (
    <ReportPageView
      {...args}
      overview={overview}
      selectedPeriodValue={overview.selectedPeriodValue}
      loadHistory={overview.multiYear ? args.loadHistory : undefined}
      onPeriodChange={(value) => {
        args.onPeriodChange(value);
        const request = parseMultiYearRequest(value);
        if (request && !("lifetime" in request))
          setOverview(
            groceries(
              request.requestedYears,
              short ? 2 : request.requestedYears,
            ),
          );
      }}
      onBreakdownAccountDoubleClick={(id) => {
        args.onBreakdownAccountDoubleClick(id);
        setDetail(true);
      }}
    />
  );
}
