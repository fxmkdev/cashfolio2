import { Button, Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { Lookback } from "./chart-range";
import type { useLookback } from "./use-lookback";

export function LookbackControls({
  range: { presets, shown, target, page, monthly },
  onChange,
}: {
  range: ReturnType<typeof useLookback>;
  onChange: (value: Lookback) => void;
}) {
  const { t } = useTranslation("reports");
  if (presets.length < 2) return null;
  return (
    <Group gap={4} role="group" aria-label={t("historyRange")}>
      {presets.map(({ value, label, size }) => (
        <Button
          key={value}
          size="compact-sm"
          variant={size === shown ? "light" : "subtle"}
          aria-pressed={size === shown}
          loading={page.loading && size === target}
          onClick={() => onChange(value)}
        >
          {label}
        </Button>
      ))}
      {page.loading && (
        <Text size="sm" role="status">
          {monthly ? t("loadingMonthly") : t("loadingYearly")}
        </Text>
      )}
      {page.error && (
        <>
          <Text role="alert" size="sm">
            {page.error}
          </Text>
          <Button size="compact-sm" variant="light" onClick={page.retry}>
            {t("retry")}
          </Button>
        </>
      )}
      {page.data === null && (
        <>
          <Text role="alert" size="sm">
            {monthly ? t("monthlyStale") : t("yearlyStale")}
          </Text>
          <Button
            size="compact-sm"
            variant="light"
            onClick={() => window.location.reload()}
          >
            {t("reload")}
          </Button>
        </>
      )}
    </Group>
  );
}
