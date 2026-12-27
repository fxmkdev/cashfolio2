import { useTranslation } from "react-i18next";
import { Center, SegmentedControl } from "@mantine/core";
import { IconChartBar, IconChartDonut, IconTable } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import type {
  AllocationChartType,
  BreakdownChartType,
} from "../-breakdown/-breakdown-types";

export type ChartTypeOption<TValue extends string> = {
  value: TValue;

  icon: ReactNode;
};

export const ALLOCATION_CHART_TYPE_OPTIONS = [
  {
    value: "donut",
    icon: <IconChartDonut size={16} />,
  },
  {
    value: "table",
    icon: <IconTable size={16} />,
  },
] as const satisfies readonly ChartTypeOption<AllocationChartType>[];

export const BREAKDOWN_CHART_TYPE_OPTIONS = [
  { value: "bar", icon: <IconChartBar size={16} /> },
  { value: "table", icon: <IconTable size={16} /> },
] as const satisfies readonly ChartTypeOption<BreakdownChartType>[];

type ChartTypeSegmentedControlProps<TValue extends string> = {
  ariaLabel: string;
  value: TValue;
  options: readonly ChartTypeOption<TValue>[];
  onChange: (value: TValue) => void;
};

export function ChartTypeSegmentedControl<TValue extends string>({
  ariaLabel,
  value,
  options,
  onChange,
}: ChartTypeSegmentedControlProps<TValue>) {
  const { t } = useTranslation("reports");
  const isHydrated = useHydrated();
  const allowedValues = new Set<string>(options.map((option) => option.value));

  return (
    <SegmentedControl
      size="sm"
      disabled={!isHydrated}
      aria-label={ariaLabel}
      value={value}
      onChange={(nextValue) => {
        if (allowedValues.has(nextValue)) {
          onChange(nextValue as TValue);
        }
      }}
      data={options.map((option) => ({
        value: option.value,
        label: (
          <Center style={{ gap: 6 }}>
            {option.icon}
            {option.value === "table"
              ? t("reports:table")
              : option.value === "bar"
                ? t("reports:bar")
                : option.value === "donut"
                  ? t("reports:donut")
                  : t("reports:waterfall")}
          </Center>
        ),
      }))}
    />
  );
}
