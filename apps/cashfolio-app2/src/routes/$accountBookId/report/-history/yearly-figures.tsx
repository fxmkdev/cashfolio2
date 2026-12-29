import { Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { difference, type yearlySummary } from "./yearly-history";

export function YearlyFigures({
  summary: { current, range, previous, average, count },
  seriesLabel,
  currencyFormatter,
  balance,
}: {
  summary: ReturnType<typeof yearlySummary>;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
  balance: boolean;
}) {
  const { t } = useTranslation("reports");
  const { locale, currency, minimumFractionDigits, maximumFractionDigits } =
    currencyFormatter.resolvedOptions();
  const amountFormat = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
    signDisplay: "exceptZero",
  });
  const percentFormat = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  function comparison(label: string, baseline: number | null) {
    const delta = baseline === null ? null : difference(current, baseline);
    return (
      <div>
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        <Text size="lg" fw={600}>
          {baseline === null ? "—" : currencyFormatter.format(baseline)}
        </Text>
        {delta && (
          <Text size="sm">
            {amountFormat.format(delta.amount)}
            {delta.rate !== null && ` (${percentFormat.format(delta.rate)})`}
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
          {currencyFormatter.format(current)}
        </Text>
        <Text size="sm">{range}</Text>
      </div>
      {comparison(t("reports:previousYear"), previous)}
      {average !== null &&
        comparison(t("reports:yearlyAverage", { count }), average)}
    </Group>
  );
}
