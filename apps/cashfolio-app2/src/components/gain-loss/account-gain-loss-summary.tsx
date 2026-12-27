import { performanceMessage } from "@/shared/reporting/performance-diagnostic";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Card,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import type {
  AccountGainLossDetails,
  AccountGainLossSummary as Summary,
} from "@/shared/accounts/account-gain-loss";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
} from "@/shared/units/unit-format";

export function GainLossSummaryValues({
  summary,
  referenceCurrency,
}: {
  summary: Summary;
  referenceCurrency: string;
}) {
  const { t } = useTranslation("reports");

  const locale = useUserLocale();
  const formatter = createDisplayNumberFormatter({
    locale,
    style: "currency",
    currency: referenceCurrency,
    decimals: getCurrencyDecimals(referenceCurrency),
  });
  return (
    <SimpleGrid cols={{ base: 1, xs: 3 }}>
      {(
        [
          ["total", t("reports:total"), summary.totalGainLoss],
          ["realised", t("reports:realised"), summary.realizedGainLoss],
          ["unrealised", t("reports:unrealised"), summary.unrealizedGainLoss],
        ] as const
      ).map(([id, label, amount]) => (
        <Stack key={id} gap={2}>
          <Text size="sm" c="dimmed">
            {label}
          </Text>
          <Text
            fw={700}
            c={
              amount == null || amount === 0
                ? undefined
                : amount > 0
                  ? "green"
                  : "red"
            }
            data-testid={`account-gain-loss-${id}`}
          >
            {amount == null ? "—" : formatter.format(amount)}
          </Text>
        </Stack>
      ))}
    </SimpleGrid>
  );
}

export function AccountGainLossSummaryView(args: {
  data?: AccountGainLossDetails;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onViewCalculation: () => void;
}) {
  const { t } = useTranslation("reports");

  const locale = useUserLocale();
  if (args.data && !args.data.applicable) return null;
  return (
    <Card withBorder radius="md" p="md" mb="md">
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>{t("reports:gainLossSinceStart")}</Title>
          <Button
            variant="subtle"
            size="xs"
            disabled={!args.data}
            onClick={args.onViewCalculation}
          >
            {t("reports:showCalculation")}
          </Button>
        </Group>
        {args.loading ? (
          <Loader size="sm" aria-label={t("reports:loadingGainLoss")} />
        ) : null}
        {args.error ? (
          <Alert color="red" title={t("reports:gainLossUnavailable")}>
            {args.error}
            <Button variant="subtle" onClick={args.onRetry}>
              {t("reports:retry")}
            </Button>
          </Alert>
        ) : null}
        {args.data ? (
          <>
            <Text size="xs" c="dimmed">
              {t("reports:dates", {
                start: formatUtcDateForLocale(
                  new Date(args.data.startDate),
                  locale,
                ),
                end: formatUtcDateForLocale(
                  new Date(args.data.asOfDate),
                  locale,
                ),
              })}
            </Text>
            <GainLossSummaryValues
              summary={args.data.summary}
              referenceCurrency={args.data.referenceCurrency}
            />
            {args.data.diagnostics.length ? (
              <Alert color="yellow" title={t("reports:incomplete")}>
                {[
                  ...new Set(
                    args.data.diagnostics.map((item) =>
                      performanceMessage(item.code, t),
                    ),
                  ),
                ].join(" ")}
              </Alert>
            ) : null}
            <Text size="xs" c="dimmed">
              {t("reports:gainLossHelp")}
            </Text>
          </>
        ) : null}
      </Stack>
    </Card>
  );
}
