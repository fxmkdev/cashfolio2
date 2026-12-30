import type { summaryComparisons } from "./-summary-comparisons";
import { useTranslation } from "react-i18next";
import type { HistoryMetric } from "@/shared/reporting/history-metric";
import classes from "./-page-view.module.css";
import { Card, SimpleGrid, Stack, Text } from "@mantine/core";

export type StatCardData = {
  id: HistoryMetric;
  label: string;
  value: string;
  valueColor: "green" | "red" | "dimmed";
  secondaryValue?: string;
};

type Selection = {
  metric: HistoryMetric;
  onChange: (metric: HistoryMetric) => void;
};

function StatCard({
  card,
  selection,
  change,
}: {
  change?: string;
  card: StatCardData;
  selection?: Selection;
}) {
  const { t } = useTranslation("reports");
  const { id, label, value, valueColor, secondaryValue } = card;
  const content = (
    <Stack component="span" gap={4} align="center" maw="100%">
      <Text span c="dimmed" fw={600} ta="center">
        {label}
      </Text>
      <Text span data-testid="stat-value" fw={700} fz="xl" c={valueColor}>
        {value}
      </Text>
      {change && (
        <Text span size="sm" c="dimmed" ta="center">
          {change}
        </Text>
      )}
      {secondaryValue ? (
        <Text span c="dimmed" fw={500} fz="sm" ta="center">
          {t("reports:savingsRate")} <span>{secondaryValue}</span>
        </Text>
      ) : null}
    </Stack>
  );
  const props = {
    withBorder: true,
    radius: "md",
    p: "lg",
    className: selection ? classes.metricButton : classes.staticMetric,
    "data-testid": `period-stat-card-${id}`,
  };
  return selection ? (
    <Card
      {...props}
      component="button"
      type="button"
      aria-pressed={selection.metric === id}
      onClick={() => selection.onChange(id)}
    >
      {content}
    </Card>
  ) : (
    <Card {...props}>{content}</Card>
  );
}

export function PeriodStatsCardsSection(args: {
  statCards: StatCardData[];
  endOfPeriodStatCards: StatCardData[];
  comparisons?: ReturnType<typeof summaryComparisons>;
  selection?: Selection;
}) {
  const { t } = useTranslation("reports");

  const renderCard = (card: StatCardData) => (
    <StatCard
      change={args.comparisons?.change(card.id)}
      key={card.id}
      card={card}
      selection={args.selection}
    />
  );
  return (
    <>
      <Stack gap="xs">
        {args.comparisons && (
          <Text role="status" c="dimmed" size="sm" ta="center">
            {args.comparisons.caption}
          </Text>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 6 }} spacing="lg">
          {args.statCards.map(renderCard)}
        </SimpleGrid>
      </Stack>
      <Stack gap="xs">
        <Text c="dimmed" size="sm" ta="center">
          {t("reports:atEnd")}
          {args.comparisons?.closingCaption &&
            ` · ${args.comparisons.closingCaption}`}
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg">
          {args.endOfPeriodStatCards.map(renderCard)}
        </SimpleGrid>
      </Stack>
    </>
  );
}
