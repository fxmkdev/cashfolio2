import { RoundedAmount, AmountButton } from "../-amount";
import { ActualAmount } from "./actual-amount";
import { Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { createChangeFormatter, type yearlySummary } from "./yearly-history";

export function YearlyFigures({
  summary: { current, range, previous, average, count, issue },
  seriesLabel,
  currencyFormatter,
  balance,
  showComparisons = true,
}: {
  showComparisons?: boolean;
  summary: ReturnType<typeof yearlySummary>;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
  balance: boolean;
}) {
  const { t } = useTranslation("reports");
  const formatChange = createChangeFormatter(currencyFormatter);
  function comparison(label: string, baseline: number | null) {
    return (
      <div>
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        <Text size="lg" fw={600}>
          <RoundedAmount value={baseline} format={currencyFormatter} />
        </Text>
        {baseline !== null && issue !== "unavailable" && (
          <Text size="sm">
            <AmountButton detail={formatChange(current, baseline)}>
              {formatChange(current, baseline, 1, "rounded")}
            </AmountButton>
            {issue && " ⚠"}
          </Text>
        )}
      </div>
    );
  }
  return (
    <Group
      align="flex-start"
      gap="xl"
      role="group"
      aria-label={seriesLabel}
      aria-live="polite"
    >
      <div>
        <Text size="sm" c="dimmed">
          {balance ? t("reports:closingBalance") : t("reports:total")}
        </Text>
        <Text size="lg" fw={600}>
          <ActualAmount
            value={current}
            issue={issue}
            format={currencyFormatter}
          />
        </Text>
        <Text size="sm">{range}</Text>
      </div>
      {showComparisons && comparison(t("reports:previousYear"), previous)}
      {showComparisons &&
        average !== null &&
        comparison(t("reports:yearlyAverage", { count }), average)}
    </Group>
  );
}
