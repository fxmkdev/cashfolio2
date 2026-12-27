import type { ProviderFailure } from "@/shared/securities/failures";
import { providerMessage } from "./provider-message";
import { useTranslation } from "react-i18next";
import { useEffect, useRef } from "react";
import {
  Alert,
  Button,
  Skeleton,
  Paper,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  SecuritySearchControls,
  type SecuritySearchControlsProps,
} from "./search-controls";
import { TopPageHeader } from "../layout/top-page-header";
import {
  SecurityResultsGrid,
  type SecurityResultsGridHandle,
} from "./results-grid";
import { SecurityDetails } from "./security-details";
import type { HistoryState, PriceRange, SecurityListing } from "./types";
import type { SecurityMetadata } from "@/shared/securities/contracts";
import classes from "./security-search.module.css";

export type SecuritySearchViewProps = SecuritySearchControlsProps & {
  preferenceLoadError?: boolean;
  preferenceSaveError?: boolean;
  onRetryPreferenceLoad?: () => void;
  onRetryPreferenceSave?: () => void;
  selectionPending?: boolean;
  selectionError?: "missing" | "failed" | ProviderFailure | null;
  exchangeFailure?: ProviderFailure;
  onRetrySelection?: () => void;
  metadataPending?: boolean;
  page: number;
  selectedListing: SecurityListing | null;
  history: HistoryState;
  metadata: SecurityMetadata | null;
  range: PriceRange;
  onPageChange: (page: number) => void;
  onSelect: (id: string | null) => void;
  onCloseDetails: () => void;
  onRangeChange: (range: PriceRange) => void;
  onRetrySearch: () => void;
  onRetryHistory: () => void;
  onCopySymbol: (symbol: string) => Promise<void>;
};

export function SecuritySearchView(props: SecuritySearchViewProps) {
  const { t } = useTranslation("securities");
  const { search, selectedListing } = props;
  const grid = useRef<SecurityResultsGridHandle>(null);
  const previousSelection = useRef<string | null>(null);
  const selectedId =
    search.status === "ready" ? (selectedListing?.id ?? null) : null;
  useEffect(() => {
    if (
      previousSelection.current &&
      !selectedId &&
      !props.selectionPending &&
      !props.selectionError
    ) {
      grid.current?.focusListing(previousSelection.current);
    }
    previousSelection.current = selectedId;
  }, [selectedId, props.selectionPending, props.selectionError]);
  const exchangeLabel =
    search.status !== "idle" && search.criteria.exchange
      ? (props.exchanges.find((item) => item.value === search.criteria.exchange)
          ?.label ?? search.criteria.exchange)
      : null;

  return (
    <section className={classes.page} aria-label={t("navigation:securities")}>
      <TopPageHeader
        heading={<Title order={1}>{t("navigation:securities")}</Title>}
        description={
          <Text c="dimmed" size="sm">
            {t("securities:intro")}
          </Text>
        }
      />
      <div
        className={classes.workspace}
        data-details-open={
          selectedId || props.selectionPending || props.selectionError
            ? true
            : undefined
        }
      >
        <div className={classes.resultsPane}>
          <SecuritySearchControls {...props} />
          {props.preferenceLoadError && (
            <Alert color="red" title={t("securities:loadPreference")}>
              <Text size="sm">{t("securities:preferenceError")}</Text>
              <Button variant="light" onClick={props.onRetryPreferenceLoad}>
                {t("securities:retryPreference")}
              </Button>
            </Alert>
          )}
          {props.preferenceSaveError && (
            <Alert color="red" title={t("securities:savePreference")}>
              <Text size="sm">{t("securities:saveError")}</Text>
              <Button variant="light" onClick={props.onRetryPreferenceSave}>
                {t("securities:retrySave")}
              </Button>
            </Alert>
          )}
          {props.exchangeStatus === "error" && (
            <Alert
              color="red"
              title={t("securities:exchangesUnavailable")}
              role="alert"
            >
              <Text size="sm">
                {props.exchangeFailure
                  ? providerMessage(props.exchangeFailure, t)
                  : t("securities:exchangeError")}
              </Text>
              {!props.exchangeFailure && (
                <Button variant="light" onClick={props.onLoadExchanges}>
                  {t("securities:retryExchanges")}
                </Button>
              )}
            </Alert>
          )}
          {search.status !== "idle" && (
            <Text size="sm" c="dimmed" aria-label={t("securities:submitted")}>
              {search.criteria.query
                ? t("resultsFor", { query: search.criteria.query })
                : t("securities:all")}
              {exchangeLabel
                ? ` · ${exchangeLabel}`
                : ` · ${t("allExchangesSummary")}`}
            </Text>
          )}
          {search.status === "idle" ? (
            <Paper withBorder p="xl">
              <Text c="dimmed" ta="center">
                {t("securities:prompt")}
              </Text>
            </Paper>
          ) : search.status === "loading" ? (
            <Skeleton height={180} aria-label={t("securities:loading")} />
          ) : search.status === "error" ? (
            <Alert
              color="red"
              title={t("securities:searchUnavailable")}
              role="alert"
            >
              <Stack gap="sm" align="start">
                <Text size="sm">{t("searchError")}</Text>
                <Button variant="light" onClick={props.onRetrySearch}>
                  {t("securities:retrySearch")}
                </Button>
              </Stack>
            </Alert>
          ) : (
            <SecurityResultsGrid
              ref={grid}
              key={search.source.key}
              source={search.source}
              page={props.page}
              selectedId={selectedId}
              onPageChange={props.onPageChange}
              onSelect={props.onSelect}
            />
          )}
        </div>
        {(props.selectionPending || props.selectionError) && (
          <Paper
            component="section"
            aria-label={t("securities:details")}
            withBorder
            p="md"
            className={classes.detailsPane}
          >
            <Stack>
              <Button variant="subtle" onClick={props.onCloseDetails}>
                {t("securities:back")}
              </Button>
              {props.selectionPending ? (
                <Skeleton
                  height={300}
                  aria-label={t("securities:loadingDetails")}
                />
              ) : (
                <Alert color="red" title={t("securities:selectionUnavailable")}>
                  <Text size="sm">
                    {props.selectionError === "missing"
                      ? t("missing")
                      : !props.selectionError ||
                          props.selectionError === "failed"
                        ? t("selectionError")
                        : providerMessage(props.selectionError, t)}
                  </Text>
                  {(props.selectionError === "missing" ||
                    props.selectionError === "failed") && (
                    <Button variant="light" onClick={props.onRetrySelection}>
                      {t("securities:retrySelection")}
                    </Button>
                  )}
                </Alert>
              )}
            </Stack>
          </Paper>
        )}
        {search.status === "ready" && selectedListing && (
          <SecurityDetails
            key={selectedListing.id}
            listing={selectedListing}
            history={props.history}
            metadataPending={props.metadataPending}
            isin={
              props.metadata?.listingId === selectedListing.id
                ? props.metadata.isin
                : null
            }
            range={props.range}
            onClose={props.onCloseDetails}
            onRangeChange={props.onRangeChange}
            onRetryHistory={props.onRetryHistory}
            onRefreshResults={props.onRetrySearch}
            onCopySymbol={props.onCopySymbol}
          />
        )}
      </div>
    </section>
  );
}
