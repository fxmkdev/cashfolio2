import { AmountButton } from "./-amount";
import { useDisplay } from "./-display";
import { seriesHighlight } from "@/components/charts/series-highlight";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Card, Stack, Text, Title } from "@mantine/core";
import type {
  AgCartesianChartOptions,
  AgWaterfallSeriesOptions,
} from "ag-charts-community";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import classes from "./-page-view.module.css";

type WaterfallDatum = {
  label: string;
  amount: number;
};

type WaterfallTotal = {
  totalType: "subtotal" | "total";
  index: number;
  axisLabel: string;
};

export type ContributionChartStats = {
  income: number;
  expenses: number;
  gainsLosses: number;
};

export type ContributionWaterfallModel = {
  data: WaterfallDatum[];
  amountByLabel: Record<string, number>;
  totals: WaterfallTotal[];
};

function getGainLossLabel(amount: number, t: TFunction<string>): string {
  return amount >= 0 ? t("reports:gain") : t("reports:loss");
}

export function buildContributionWaterfallModel(
  args: {
    stats: ContributionChartStats;
  },
  t: TFunction<string>,
): ContributionWaterfallModel {
  const gainLossLabel = getGainLossLabel(args.stats.gainsLosses, t);
  const data: WaterfallDatum[] = [
    {
      label: t("reports:income"),
      amount: args.stats.income,
    },
    {
      label: t("reports:expenses"),
      amount: -args.stats.expenses,
    },
    {
      label: gainLossLabel,
      amount: args.stats.gainsLosses,
    },
  ];
  const [incomeDatum, expensesDatum, gainsLossesDatum] = data;
  const savingsAmount = incomeDatum.amount + expensesDatum.amount;
  const totalReturnAmount = savingsAmount + gainsLossesDatum.amount;

  return {
    data,
    amountByLabel: {
      [incomeDatum.label]: incomeDatum.amount,
      [expensesDatum.label]: expensesDatum.amount,
      [gainsLossesDatum.label]: gainsLossesDatum.amount,
      [t("reports:savings")]: savingsAmount,
      [t("reports:totalReturn")]: totalReturnAmount,
    },
    totals: [
      {
        totalType: "subtotal",
        index: 1,
        axisLabel: t("reports:savings"),
      },
      {
        totalType: "total",
        index: 2,
        axisLabel: t("reports:totalReturn"),
      },
    ],
  };
}

export function ContributionChartCard(args: {
  stats: ContributionChartStats;
  currencyFormatter: Intl.NumberFormat;
  locale: string;
  colors: DashboardChartThemeColors;
  waterfallPalette: {
    positive: string;
    negative: string;
    total: string;
  };
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const { colors, currencyFormatter, locale, stats, waterfallPalette } = args;
  const { expenses, gainsLosses, income } = stats;
  const amountCompactFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        notation: "compact",
        maximumFractionDigits: 1,
      }),
    [locale],
  );
  const waterfallModel = useMemo(
    () =>
      buildContributionWaterfallModel(
        {
          stats: { expenses, gainsLosses, income },
        },
        t,
      ),
    [t, expenses, gainsLosses, income],
  );
  const gainLossLabel =
    display?.flow("gainsLosses").value === null
      ? t("reports:gainLoss")
      : getGainLossLabel(gainsLosses, t);
  const figures = useMemo(() => {
    if (!display) return;
    const expense = display.flow("expenses");
    return new Map([
      [t("reports:income"), display.flow("income")],
      [
        t("reports:expenses"),
        display.amount(-expense.total || 0, expense.issue),
      ],
      [gainLossLabel, display.flow("gainsLosses")],
      [t("reports:savings"), display.flow("savings")],
      [t("reports:totalReturn"), display.flow("totalReturn")],
    ]);
  }, [display, gainLossLabel, t]);
  const incomplete =
    figures && [...figures.values()].some((figure) => figure.issue);
  const missing =
    figures && [...figures.values()].some((figure) => figure.value === null);
  const waterfallSeries = useMemo<AgWaterfallSeriesOptions<WaterfallDatum>>(
    () => ({
      type: "waterfall",
      highlight: seriesHighlight.waterfall,
      xKey: "label",
      yKey: "amount",
      yName: t("reports:amount"),
      widthRatio: 0.72,
      totals: waterfallModel.totals,
      item: {
        positive: {
          fill: waterfallPalette.positive,
          stroke: waterfallPalette.positive,
        },
        negative: {
          fill: waterfallPalette.negative,
          stroke: waterfallPalette.negative,
        },
        total: {
          fill: waterfallPalette.total,
          stroke: waterfallPalette.total,
        },
      },
      tooltip: {
        renderer: ({ datum, itemType }) => {
          const label =
            itemType === "subtotal"
              ? t("reports:savings")
              : itemType === "total"
                ? t("reports:totalReturn")
                : datum.label;
          const figure = figures?.get(label);
          const amount = waterfallModel.amountByLabel[label] ?? 0;

          return {
            heading: label,
            data: [
              {
                label: display?.caption ?? t("reports:total"),
                value:
                  display && figure
                    ? display.tooltip(figure)
                    : currencyFormatter.format(amount),
              },
            ],
          };
        },
      },
    }),
    [t, currencyFormatter, waterfallPalette, waterfallModel, display, figures],
  );
  const waterfallChartOptions = useMemo<AgCartesianChartOptions>(
    () => ({
      // Keep unrounded bar geometry so automatic waterfall totals do not compound rounding.
      data: display
        ? waterfallModel.data.map((row) => ({
            ...row,
            amount: row.amount / display.divisor,
          }))
        : waterfallModel.data,
      height: 360,
      background: {
        visible: false,
      },
      theme: {
        params: {
          textColor: colors.chartTextColor,
          foregroundColor: colors.chartTextColor,
          borderColor: colors.themeBorderColor,
          tooltipBackgroundColor: colors.tooltipBackgroundColor,
          tooltipBorder: true,
          tooltipTextColor: colors.tooltipTextColor,
          tooltipSubtleTextColor: colors.tooltipSubtleTextColor,
        },
      },
      legend: {
        enabled: false,
      },
      series: [waterfallSeries],
      axes: {
        x: {
          type: "category",
          label: { truncate: false },
        },
        y: {
          type: "number",
          label: {
            formatter: ({ value }) => amountCompactFormatter.format(value),
          },
          crossLines: [
            {
              type: "line",
              value: 0,
              stroke: colors.zeroLineColor,
              strokeWidth: 1,
              lineDash: [5, 5],
            },
          ],
        },
      },
    }),
    [
      amountCompactFormatter,
      colors,
      waterfallModel.data,
      waterfallSeries,
      display,
    ],
  );

  return (
    <Card withBorder radius="md" p="md" data-report-section="contribution">
      <Stack gap="sm">
        <Title order={4}>{t("reports:contribution")}</Title>
        <Text c="dimmed" size="sm">
          {t("reports:contributionHelp", { result: gainLossLabel })}
        </Text>
        {display && (
          <Text c="dimmed" size="sm">
            {display.caption}
          </Text>
        )}
        {display && incomplete && <Text c="orange">{display.warning}</Text>}
        {display && figures && missing ? (
          <Stack gap={4}>
            {[...figures].map(([label, figure]) => (
              <Text key={label}>
                {figure.value === null ? (
                  [label, display.tooltip(figure)].join(" · ")
                ) : (
                  <AmountButton
                    detail={[label, display.tooltip(figure)].join(" · ")}
                  >
                    {label} · {display.summary(figure)}
                  </AmountButton>
                )}
              </Text>
            ))}
          </Stack>
        ) : (
          <div className={classes.chartContainer}>
            <LocalizedChart options={waterfallChartOptions} />
          </div>
        )}
      </Stack>
    </Card>
  );
}
