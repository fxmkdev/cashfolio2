import { providerMessage } from "./provider-message";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Button,
  Badge,
  Group,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useUserLocale } from "@/user-locale-context";
import { SecurityPriceChart } from "./price-chart";
import { HistoryRetry } from "./history-retry";
import { historyChartData } from "./history-chart-data";
import type { HistoryState, PriceRange, SecurityListing } from "./types";

export function SecurityHistoryPanel({
  listing,
  history,
  range,
  onRangeChange,
  onRetryHistory,
  onRefreshResults,
}: {
  listing: SecurityListing;
  history: HistoryState;
  range: PriceRange;
  onRangeChange: (range: PriceRange) => void;
  onRetryHistory: () => void;
  onRefreshResults: () => void;
}) {
  const { t } = useTranslation("securities");
  const locale = useUserLocale();
  const latest = history.status === "ready" ? history.points.at(-1) : undefined;
  const represented =
    history.status === "ready"
      ? historyChartData(history.points, history.omissions)
      : [];
  return (
    <>
      {listing.hasHistory === false ? (
        <Alert title={t("securities:noHistory")}>
          {t("securities:noHistoryInfo")}
        </Alert>
      ) : (
        <Stack gap="sm">
          <Group justify="space-between">
            <Group gap="sm">
              <Title order={3}>{t("securities:history")}</Title>
              {history.status === "loading" ? (
                <Skeleton
                  height={20}
                  width={56}
                  aria-label={t("securities:loadingCurrency")}
                />
              ) : (
                <Badge variant="light" color="gray">
                  {listing.currency ?? t("securities:currencyUnknown")}
                </Badge>
              )}
            </Group>
            <SegmentedControl
              aria-label={t("securities:range")}
              value={range}
              data={[
                "1M",
                "6M",
                { value: "1Y", label: t("year") },
                { value: "5Y", label: t("years") },
              ]}
              onChange={(value) => onRangeChange(value as PriceRange)}
            />
          </Group>
          <Text size="sm" c="dimmed">
            {t("securities:unadjusted")}
          </Text>
          {history.status === "loading" ? (
            <Skeleton
              height={200}
              aria-label={t("securities:loadingHistory")}
            />
          ) : history.status === "error" ? (
            <Alert
              color="red"
              title={t("securities:historyUnavailable")}
              role="alert"
            >
              <Stack gap="sm" align="start">
                <Text size="sm">
                  {!history.reason
                    ? t("historyError")
                    : history.reason === "expired"
                      ? t("expired")
                      : history.reason === "missing-mic"
                        ? t("missingMic")
                        : providerMessage(history.reason, t)}
                </Text>
                {history.reason === "expired" && (
                  <Button variant="light" onClick={onRefreshResults}>
                    {t("refreshResults")}
                  </Button>
                )}
                {!history.reason && <HistoryRetry onRetry={onRetryHistory} />}
              </Stack>
            </Alert>
          ) : history.status === "unavailable" ? (
            <Alert
              title={t("securities:historyUnavailable")}
              color={history.reason === "no-data" ? "blue" : "yellow"}
              role="alert"
            >
              <Stack gap="sm">
                <Text size="sm">
                  {history.reason === "no-data"
                    ? t("noData")
                    : history.reason === "no-usable-prices"
                      ? t("unusable")
                      : t("invalid")}
                </Text>
                <HistoryRetry
                  retryAt={history.retryAt}
                  onRetry={onRetryHistory}
                />
              </Stack>
            </Alert>
          ) : history.points.length === 0 ? (
            <Text role="status">
              {history.omissions.length
                ? t("securities:noClosing")
                : t("securities:noPrices")}
            </Text>
          ) : (
            <>
              {history.omissions.length > 0 && (
                <Alert
                  title={t("securities:partial")}
                  color="yellow"
                  role="status"
                >
                  {t("omitted", {
                    count: history.omissions.length,
                    number: new Intl.NumberFormat(locale).format(
                      history.omissions.length,
                    ),
                  })}
                </Alert>
              )}
              {latest && (
                <Text size="sm" aria-label={t("securities:latestLabel")}>
                  {t("latest")}{" "}
                  {new Intl.NumberFormat(locale, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }).format(latest.close)}
                  {listing.currency ? ` ${listing.currency}` : ""} ·{" "}
                  {new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                    timeZone: "UTC",
                  }).format(new Date(`${latest.date}T00:00:00Z`))}
                </Text>
              )}
              <SecurityPriceChart
                name={listing.name}
                currency={listing.currency}
                points={history.points}
                omissions={history.omissions}
                range={range}
              />
              <Text size="xs" c="dimmed" aria-label={t("securities:period")}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeZone: "UTC",
                }).formatRange(
                  new Date(`${represented[0]!.date}T00:00:00Z`),
                  new Date(`${represented.at(-1)!.date}T00:00:00Z`),
                )}
              </Text>
            </>
          )}
        </Stack>
      )}
    </>
  );
}
