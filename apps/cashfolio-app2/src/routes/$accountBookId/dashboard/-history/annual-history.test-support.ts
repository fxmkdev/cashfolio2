import type { YearSpan } from "@/shared/reporting/multi-year-period";
import { historyBatch, olderBook } from "./card.story-fixtures";
import type { HistoryRequestProps } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

export function annualFixture(
  yearCount: number = 5,
  requestedYears: YearSpan = 5,
) {
  const first = 2026 - yearCount;
  const overview: HistoryRequestProps["overview"] = {
    ...olderBook,
    minBookingDate: yearCount === 2 ? "2023-07-15" : "2010-01-01",
    selectedGranularity: "multi-year",
    selectedYear: 2025,
    selectedMonth: null,
    selectedPeriodValue: `last-${requestedYears}-years`,
    selectedPeriodSpecifier: `last-${requestedYears}-years`,
    selectedPeriodLabel: `${first}–2025`,
    periodDateRange: { from: `${first}-01-01`, to: "2025-12-31" },
    multiYear: { requestedYears, yearCount, monthCount: yearCount * 12 },
    stats: { ...olderBook.stats, expenses: 1200 },
  };
  const batch: ReportHistoryBatch = {
    ...historyBatch,
    points: Array.from({ length: yearCount }, (_, i) => ({
      ...historyBatch.points[0],
      periodValue: String(first + i),
      periodLabel: String(first + i),
      periodEndDate: `${first + i}-12-31T00:00:00.000Z`,
      expenses: first + i === 2025 ? 1200 : 0,
    })),
  };
  return { overview, batch };
}
