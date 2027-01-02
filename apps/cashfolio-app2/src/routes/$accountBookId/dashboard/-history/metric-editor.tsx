import { useState } from "react";
import {
  Button,
  CloseButton,
  Group,
  Modal,
  Stack,
  Text,
  Box,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import {
  getHistoryMetricLabel,
  historyMetricOptions,
  isAreaHistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  presets,
  resolveMetric,
  validComparison,
  type MetricSelection,
} from "./metric-comparison";
import type { useHistoryView } from "./use-history-view";

export function MetricEditor({
  history,
  hasCashAccounts,
  close,
}: {
  history: ReturnType<typeof useHistoryView>;
  hasCashAccounts: boolean;
  close: () => void;
}) {
  const { t } = useTranslation("reports");
  const { pickerOptions, view, option, selectedMetrics } = history;
  const [draft, setDraft] = useState<MetricSelection[]>(
    () =>
      selectedMetrics ?? [{ metric: view.metric, scope: view.scope, option }],
  );
  const slots = draft.map((item) =>
    resolveMetric(item, pickerOptions, hasCashAccounts),
  );
  const valid = validComparison(draft);
  const metrics = historyMetricOptions(t)
    .map((item) => item.value)
    .filter((metric) => metric !== "cashFlow" || hasCashAccounts);
  const compatible = metrics.filter(
    (metric) =>
      isAreaHistoryMetric(metric) === isAreaHistoryMetric(draft[0].metric),
  );
  return (
    <Modal
      opened
      onClose={close}
      title={selectedMetrics ? t("editComparison") : t("compareMetrics")}
      centered
      size="lg"
      returnFocus={false}
    >
      <Stack>
        <Group gap="xs">
          {presets.map(([a, b]) => (
            <Button
              key={a}
              size="compact-sm"
              variant="light"
              onClick={() =>
                setDraft([
                  { metric: a, scope: "total" },
                  { metric: b, scope: "total" },
                ])
              }
            >
              {t("metricPair", {
                first: getHistoryMetricLabel(a, t),
                second: getHistoryMetricLabel(b, t),
              })}
            </Button>
          ))}
        </Group>
        <Text size="sm" c="dimmed">
          {isAreaHistoryMetric(draft[0].metric)
            ? t("compareBalances")
            : t("compareAmounts")}
        </Text>
        {[0, 1, 2].map((index) => {
          const item = slots[index];
          return (
            <Group key={index} align="flex-end" gap="xs">
              <Box flex={1} miw={0}>
                <HistoryViewSelect
                  key={item?.metric + ":" + item?.scope}
                  inDialog
                  label={t("compareSeries", { number: index + 1 })}
                  selectedMetric={item?.available ? item.metric : undefined}
                  scopeSelection={item ? { [item.metric]: item.scope } : {}}
                  scopeOptions={pickerOptions}
                  allowedMetrics={index === 0 ? metrics : compatible}
                  disabled={index > draft.length}
                  placeholder={
                    item && !item.available
                      ? [
                          item.option?.label ??
                            getHistoryMetricLabel(item.metric, t),
                          t("seriesUnavailable"),
                        ].join(" · ")
                      : index === 2
                        ? t("optionalSeries")
                        : t("selectMetric")
                  }
                  onViewChange={(next) => {
                    const updated = draft.slice();
                    updated[index] = resolveMetric(
                      next,
                      pickerOptions,
                      hasCashAccounts,
                    );
                    setDraft(
                      index === 0 && !compatible.includes(next.metric)
                        ? updated.slice(0, 1)
                        : updated,
                    );
                  }}
                />
              </Box>
              {index === 2 && item && (
                <CloseButton
                  size="lg"
                  aria-label={t("removeSeries")}
                  onClick={() => setDraft(draft.slice(0, 2))}
                />
              )}
            </Group>
          );
        })}
        {draft.length >= 2 && !valid && (
          <Text size="sm" c="red" role="alert">
            {t("distinctSeries")}
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            {t("historyCancel")}
          </Button>
          <Button
            disabled={!valid || slots.some((item) => !item.available)}
            onClick={() => {
              history.setMetrics(
                slots.map(({ metric, scope, option }) => ({
                  metric,
                  scope,
                  option,
                })),
              );
              close();
            }}
          >
            {t("applyMetrics")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
