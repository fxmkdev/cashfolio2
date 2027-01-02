import { Button, Loader, Menu, Text, VisuallyHidden } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { HistoryFailure } from "./lookback-status";
import type { useTimelineLines } from "./use-timeline-lines";
import type { useHistoryView } from "./use-history-view";
import styles from "./card.module.css";

export type Lines = ReturnType<typeof useHistoryView>["lines"];

export function LinesMenu({ lines }: { lines: NonNullable<Lines> }) {
  const { t } = useTranslation("reports");
  return (
    <Menu position="bottom-end" withinPortal={false}>
      <Menu.Target>
        <Button
          className={styles.lines}
          aria-label={t("reports:historyLines")}
          size="xs"
          variant={lines.rolling || lines.cumulative ? "light" : "default"}
          rightSection={
            <>
              <IconChevronDown className={styles.linesChevron} size={14} />
              <Loader
                className={styles.linesLoader}
                size={14}
                color="currentColor"
                role="progressbar"
                aria-label={t("reports:historyLines")}
              />
            </>
          }
        >
          {t("reports:historyLines")}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.CheckboxItem checked={lines.rolling} onChange={lines.setRolling}>
          {t("reports:historyRolling")}
        </Menu.CheckboxItem>
        {lines.canAccumulate && (
          <Menu.CheckboxItem
            checked={lines.cumulative}
            onChange={lines.setCumulative}
          >
            {t("reports:historyCumulative")}
          </Menu.CheckboxItem>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

export function LineStatus({
  prior,
  extra,
  model,
  yearly,
}: ReturnType<typeof useTimelineLines> & {
  yearly: boolean;
}) {
  const { t } = useTranslation("reports");
  const message = [
    prior.loading && t("reports:historyRollingLoading"),
    extra.loading && t("reports:historyCumulativeLoading"),
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <>
      <VisuallyHidden
        aria-live="polite"
        aria-atomic="true"
        data-testid="history-lines-status"
        className={message ? styles.linesLoading : undefined}
      >
        {message}
      </VisuallyHidden>
      <HistoryFailure request={prior} yearly={yearly} />
      <HistoryFailure request={extra} yearly={yearly} />
      {model?.selection.rolling &&
        !prior.loading &&
        !prior.error &&
        prior.data !== null &&
        !model.rows.some((row) => row.rolling) && (
          <Text role="status" c="dimmed" size="sm">
            {t("reports:historyRollingEmpty")}
          </Text>
        )}
      {model?.incomplete && (
        <Text c="orange" size="sm">
          {t("reports:historyLinesIncomplete")}
        </Text>
      )}
    </>
  );
}
