import { useTranslation } from "react-i18next";
import { Button, Group, Stack, Text, Title } from "@mantine/core";
import { PageShell } from "@/components/layout/page-shell";

type HistoryLoadErrorProps = {
  error?: Error;
  onRetry: () => void;
  onRestore?: () => void;
};
export function HistoryLoadError({
  error,
  onRetry,
  onRestore,
}: HistoryLoadErrorProps) {
  const { t } = useTranslation("reports");

  if (!error) return null;
  return (
    <Stack gap="xs">
      <Text c="red">{t("reports:historyFailed")}</Text>
      <Group>
        <Button onClick={onRetry}>{t("reports:retryHistory")}</Button>
        {onRestore && (
          <Button variant="default" onClick={onRestore}>
            {t("reports:restoreView")}
          </Button>
        )}
      </Group>
    </Stack>
  );
}
export function HistoryLoadingView(props: HistoryLoadErrorProps) {
  const { t } = useTranslation("reports");

  return (
    <PageShell>
      <Stack>
        <Title order={2}>{t("reports:history")}</Title>
        <HistoryLoadError {...props} />
      </Stack>
    </PageShell>
  );
}
