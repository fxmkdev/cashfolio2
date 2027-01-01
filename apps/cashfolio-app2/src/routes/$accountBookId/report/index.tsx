import { createFileRoute, redirect } from "@tanstack/react-router";
import { PERIOD_PRESET_LAST_MONTH } from "@/shared/reporting/period";
import { parsePeriodSearch } from "@/shared/reporting/report-period-search";

export const Route = createFileRoute("/$accountBookId/report/")({
  validateSearch: parsePeriodSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: "/$accountBookId/dashboard",
      params,
      search: { period: search.period ?? PERIOD_PRESET_LAST_MONTH },
      hash: true,
      replace: true,
    });
  },
});
