import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import type { useHistoryView } from "../-history/use-history-view";
import {
  breakdownDestinations,
  type BreakdownMetric,
  type HistoryDestination,
} from "./-history-destinations";

type Actions = {
  chartContext: string;
  resolve: (id: string) => HistoryDestination | undefined;
  show: (id: string) => void;
};
type History = Pick<
  ReturnType<typeof useHistoryView>,
  "hasHistory" | "options" | "onChange"
>;
const HistoryContext = createContext<
  (History & { reveal: () => void; chartContext: string }) | undefined
>(undefined);

export function BreakdownHistory({
  history: { hasHistory, options, onChange },
  chartContext,
  reveal,
  children,
}: {
  history: History;
  chartContext: string;
  reveal: () => void;
  children: ReactNode;
}) {
  const value = useMemo(
    () =>
      hasHistory
        ? { hasHistory, options, onChange, reveal, chartContext }
        : undefined,
    [hasHistory, options, onChange, reveal, chartContext],
  );
  return <HistoryContext value={value}>{children}</HistoryContext>;
}

export function useBreakdownHistory(metric: BreakdownMetric) {
  const history = useContext(HistoryContext);
  const { t } = useTranslation("reports");
  // A grid cell can outlive its column definitions while the period changes.
  const current = useRef<Actions | undefined>(undefined);
  const actions = useMemo<Actions | undefined>(() => {
    if (!history) return;
    const destinations = breakdownDestinations(
      metric,
      getHistoryMetricLabel(metric, t),
      history.options,
    );
    return {
      chartContext: history.chartContext,
      resolve: (id) => destinations.get(id),
      show(id) {
        const selection = destinations.get(id);
        if (!selection || current.current?.resolve(id) !== selection) return;
        const { metric, scope } = selection;
        history.onChange({ metric, scope });
        history.reveal();
      },
    };
  }, [history, metric, t]);
  useLayoutEffect(() => {
    current.current = actions;
    return () => {
      current.current = undefined;
    };
  }, [actions]);
  return actions;
}

export function historyActionLabel(
  t: TFunction<"reports">,
  destination: HistoryDestination,
) {
  return [
    destination.metric === "netWorth"
      ? t("reports:showNetWorthHistory")
      : t("reports:showHistory"),
    destination.label,
  ].join(" · ");
}
