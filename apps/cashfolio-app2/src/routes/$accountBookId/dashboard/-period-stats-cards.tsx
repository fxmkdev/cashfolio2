import { useAmountTooltip } from "./-amount";
import { useDisplay } from "./-display";
import type { summaryComparisons } from "./-summary-comparisons";
import { useTranslation } from "react-i18next";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import classes from "./-page-view.module.css";
import { Card, Tooltip, SimpleGrid, Stack, Text } from "@mantine/core";

export type StatCardData = {
  id: HistoryMetric;
  label: string;
  value: string;
  precise: string;
  preciseDetail?: string;
  valueColor: "green" | "red" | "dimmed";
  secondaryValue?: string;
  detail?: string;
};

type Selection = {
  metric: HistoryMetric | undefined;
  onChange: (metric: HistoryMetric) => void;
};

function StatCard({
  card,
  selection,
  change,
  preciseChange,
}: {
  change?: string;
  preciseChange?: string;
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
      {card.detail && (
        <Text span size="xs" ta="center" c="dimmed">
          {card.detail}
        </Text>
      )}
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
  const display = useDisplay();
  const { opened, events } = useAmountTooltip();
  const detail = card.preciseDetail || card.detail;
  const precise = [card.precise, detail, preciseChange]
    .filter(Boolean)
    .join(" · ");
  const props = {
    "aria-label": [
      label,
      card.precise,
      display && (isAreaHistoryMetric(id) ? display.closing : display.caption),
      detail,
      preciseChange,
      secondaryValue && t("reports:savingsRate"),
      secondaryValue,
    ]
      .filter(Boolean)
      .join(" · "),
    withBorder: true,
    radius: "md",
    p: "lg",
    className: classes.metricButton,
    "data-testid": `period-stat-card-${id}`,
    "data-report-section": `stat-${id}`,
  };
  return (
    <Tooltip label={precise} opened={opened} multiline maw={340}>
      <Card
        {...props}
        {...events}
        component="button"
        type="button"
        aria-pressed={selection && selection.metric === id}
        onClick={() => {
          events.onClick();
          selection?.onChange(id);
        }}
      >
        {content}
      </Card>
    </Tooltip>
  );
}

export function PeriodStatsCardsSection(args: {
  statCards: StatCardData[];
  endOfPeriodStatCards: StatCardData[];
  comparisons?: ReturnType<typeof summaryComparisons>;
  selection?: Selection;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const renderCard = (card: StatCardData) => (
    <StatCard
      change={args.comparisons?.change(card.id, "rounded")}
      preciseChange={args.comparisons?.change(card.id)}
      key={card.id}
      card={card}
      selection={args.selection}
    />
  );
  return (
    <>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 6 }} spacing="lg">
        {args.statCards.map(renderCard)}
      </SimpleGrid>
      <Stack gap="xs">
        <Text c="dimmed" size="sm" ta="center">
          {t("reports:atEnd")}
          {display && " · " + display.closing}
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
