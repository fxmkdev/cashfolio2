import { Button, Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { useLookback } from "./use-lookback";

export function LookbackStatus({
  range: { page, monthly },
  cancel,
  resume,
}: {
  range: ReturnType<typeof useLookback>;
  cancel?: () => void;
  resume?: () => void;
}) {
  const { t } = useTranslation("reports");
  if (resume)
    return (
      <Group>
        <Button variant="light" onClick={resume}>
          {t("historyResume")}
        </Button>
      </Group>
    );
  if (!page.loading && !page.error && page.data !== null) return null;
  return (
    <Group gap="xs">
      {page.loading && (
        <Text size="sm" role="status">
          {monthly ? t("loadingMonthly") : t("loadingYearly")}
        </Text>
      )}
      {page.loading && cancel && (
        <Button size="compact-sm" variant="subtle" onClick={cancel}>
          {t("historyCancel")}
        </Button>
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
