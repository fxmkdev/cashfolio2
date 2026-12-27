import type { HistoryFailure } from "@/shared/securities/failures";
import type {
  PricePoint,
  SecuritySearchCriteria,
  SecuritiesQuery,
  SecuritiesPage,
  PriceOmission,
  SecurityHistoryStatus,
} from "@/shared/securities/contracts";
export { RESULTS_PAGE_SIZE } from "@/shared/securities/contracts";
export type {
  SecurityListing,
  SecuritySearchCriteria,
  PriceRange,
  PricePoint,
} from "@/shared/securities/contracts";
export type SecuritiesDataSource = {
  key: string;
  loadPage: (
    query: Pick<SecuritiesQuery, "offset" | "limit">,
    signal: AbortSignal,
  ) => Promise<SecuritiesPage>;
};
export type SearchState =
  | { status: "idle" }
  | { status: "loading"; criteria: SecuritySearchCriteria }
  | { status: "error"; criteria: SecuritySearchCriteria }
  | {
      status: "ready";
      criteria: SecuritySearchCriteria;
      source: SecuritiesDataSource;
    };

export type HistoryState =
  | { status: "loading" }
  | { status: "error"; reason?: HistoryFailure }
  | ({
      points: PricePoint[];
      omissions: PriceOmission[];
    } & SecurityHistoryStatus);
