import { useTranslation } from "react-i18next";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  ActionIcon,
  Button,
  Group,
  Skeleton,
  Paper,
  Stack,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { IconArrowLeft, IconCopy, IconX } from "@tabler/icons-react";
import { SecurityHistoryPanel } from "./history-panel";
import {
  getExchangeLabel,
  getHistoryLabel,
} from "@/shared/securities/contracts";
import type { HistoryState, PriceRange, SecurityListing } from "./types";
import classes from "./security-search.module.css";

export function SecurityDetails({
  listing,
  history,
  isin,
  metadataPending = false,
  range,
  onRangeChange,
  onRetryHistory,
  onRefreshResults,
  onCopySymbol,
  onClose,
}: {
  listing: SecurityListing;
  history: HistoryState;
  isin: string | null;
  metadataPending?: boolean;
  range: PriceRange;
  onRangeChange: (range: PriceRange) => void;
  onRetryHistory: () => void;
  onRefreshResults: () => void;
  onCopySymbol: (symbol: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation("securities");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [copyState, setCopyState] = useState<
    "idle" | "copying" | "copied" | "error"
  >("idle");
  const fields: [string, string | null, boolean?, string?][] = [
    [t("securities:symbol"), listing.symbol],
    ["ISIN", isin, metadataPending],
    [t("securities:exchange"), getExchangeLabel(listing, t)],
    [t("securities:country"), listing.country],
    [t("securities:type"), listing.securityType, history.status === "loading"],
    [t("securities:currency"), listing.currency, history.status === "loading"],
    [
      t("securities:historical"),
      getHistoryLabel(listing.hasHistory, t),
      false,
      t("historyHint"),
    ],
  ];

  async function copySymbol() {
    setCopyState("copying");
    try {
      await onCopySymbol(listing.symbol);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <Paper
      component="section"
      aria-label={t("securities:details")}
      withBorder
      p="md"
      className={classes.detailsPane}
    >
      <Stack gap="lg">
        <Button
          variant="subtle"
          leftSection={<IconArrowLeft size={16} />}
          onClick={onClose}
          className={classes.backButton}
        >
          {t("securities:back")}
        </Button>
        <Group justify="space-between" align="start">
          <Stack gap={4} className={classes.detailsHeading}>
            <Title order={2} ref={heading} tabIndex={-1}>
              {listing.name}
            </Title>
            <Text c="dimmed" size="sm">
              {listing.symbol} · {getExchangeLabel(listing, t)}
            </Text>
          </Stack>
          <Tooltip label={t("securities:close")}>
            <ActionIcon
              variant="subtle"
              aria-label={t("securities:close")}
              onClick={onClose}
              className={classes.closeButton}
            >
              <IconX size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
        <Group>
          <Button
            variant="light"
            leftSection={<IconCopy size={16} />}
            onClick={copySymbol}
            loading={copyState === "copying"}
          >
            {t("securities:copy")}
          </Button>
        </Group>
        {copyState === "copied" && (
          <Text role="status" size="sm" c="teal">
            {t("securities:copied")}
          </Text>
        )}
        {copyState === "error" && (
          <Alert color="red" role="alert">
            {t("copyError", { symbol: listing.symbol })}
          </Alert>
        )}
        <dl className={classes.summary}>
          {fields.map(([label, value, pending, hint]) => (
            <div key={label}>
              <Text component="dt" size="sm" c="dimmed">
                {hint ? (
                  <Tooltip label={hint}>
                    <span tabIndex={0}>{label}</span>
                  </Tooltip>
                ) : (
                  label
                )}
              </Text>
              <Text
                component="dd"
                size="sm"
                fw={500}
                aria-label={label}
                aria-busy={pending || undefined}
              >
                {pending ? (
                  <Skeleton
                    height={16}
                    width={100}
                    aria-label={t("loadingField", { label })}
                  />
                ) : (
                  (value ?? t("securities:unknown"))
                )}
              </Text>
            </div>
          ))}
        </dl>
        <SecurityHistoryPanel
          listing={listing}
          history={history}
          range={range}
          onRangeChange={onRangeChange}
          onRetryHistory={onRetryHistory}
          onRefreshResults={onRefreshResults}
        />
      </Stack>
    </Paper>
  );
}
