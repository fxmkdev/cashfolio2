import { createFileRoute, redirect } from "@tanstack/react-router";
import { PERIOD_PRESET_LAST_MONTH } from "@/shared/reporting/period";
import { parsePeriodSearch } from "@/shared/reporting/report-period-search";

export const Route = createFileRoute(
  "/$accountBookId/report/gains-losses/$accountId",
)({
  validateSearch: parsePeriodSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: "/$accountBookId/dashboard/gains-losses/$accountId",
      params,
      search: { period: search.period ?? PERIOD_PRESET_LAST_MONTH },
      hash: true,
      replace: true,
    });
  },
});
