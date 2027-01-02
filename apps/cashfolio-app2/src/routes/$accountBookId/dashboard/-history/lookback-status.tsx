import {
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import styles from "./card.module.css";
import type { useLookback } from "./use-lookback";

type Request = Pick<
  ReturnType<typeof useLookback>["page"],
  "loading" | "error" | "retry"
> & {
  data?: unknown;
};

export function HistoryFailure({
  request,
  yearly,
}: {
  request: Request;
  yearly: boolean;
}) {
  const { t } = useTranslation("reports");
  const stale = request.data === null;
  if (!stale && !request.error) return null;
  return (
    <Group
      gap="xs"
      justify="center"
      bg="var(--mantine-color-body)"
      p="xs"
      bdrs="sm"
    >
      <Text role="alert" size="sm">
        {stale
          ? yearly
            ? t("yearlyStale")
            : t("monthlyStale")
          : request.error}
      </Text>
      <Button
        size="compact-sm"
        variant="light"
        onClick={stale ? () => window.location.reload() : request.retry}
      >
        {stale ? t("reload") : t("retry")}
      </Button>
    </Group>
  );
}

// Match the wrapping figures and range controls, including their second row on phones.
export function SummaryPlaceholder({ loading }: { loading: boolean }) {
  return (
    <Group
      gap="xs"
      aria-hidden
      className={loading ? undefined : styles.placeholder}
    >
      <Stack gap={0} w={140}>
        <Skeleton height={20} width="70%" />
        <Skeleton height={22} mt={6} />
      </Stack>
      <Skeleton className={styles.controls} height={28} width={180} />
    </Group>
  );
}

// A new grouping or scope may have no verified plot for AG Charts to cover.
export function HistoryPlaceholder({
  request,
  yearly,
  cancel,
  resume,
  explore,
}: {
  request: Request;
  yearly: boolean;
  cancel?: () => void;
  resume?: () => void;
  explore: boolean;
}) {
  const { t } = useTranslation("reports");
  return (
    <>
      <Center className={styles.chart}>
        <Stack gap="xs" align="center">
          {request.loading && (
            <>
              <Loader size="sm" />
              <Text role="status" size="sm" c="dimmed">
                {yearly ? t("loadingYearly") : t("loadingMonthly")}
              </Text>
              {cancel && (
                <Button size="compact-sm" variant="default" onClick={cancel}>
                  {t("historyCancel")}
                </Button>
              )}
            </>
          )}
          {resume && (
            <Button variant="light" onClick={resume}>
              {t("historyResume")}
            </Button>
          )}
          <HistoryFailure request={request} yearly={yearly} />
        </Stack>
      </Center>
      {explore && (
        <NativeSelect className={styles.placeholder} disabled aria-hidden />
      )}
    </>
  );
}
