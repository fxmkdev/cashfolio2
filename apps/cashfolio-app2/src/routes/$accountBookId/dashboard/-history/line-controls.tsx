import { Button, Group, Menu, Text } from "@mantine/core";
import { IconChevronDown } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { HistoryLineModel } from "./line-series";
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
          size="xs"
          variant={lines.rolling || lines.cumulative ? "light" : "default"}
          rightSection={<IconChevronDown size={14} />}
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
  model,
  yearly,
}: {
  prior?: ReturnType<typeof import("./use-report-history").useReportHistory>;
  model?: HistoryLineModel;
  yearly: boolean;
}) {
  const { t } = useTranslation("reports");
  return (
    <>
      {prior?.data === null && (
        <Group>
          <Text role="alert">
            {yearly ? t("reports:yearlyStale") : t("reports:monthlyStale")}
          </Text>
          <Button variant="light" onClick={() => window.location.reload()}>
            {t("reports:reload")}
          </Button>
        </Group>
      )}
      {prior?.loading && (
        <Text role="status" size="sm" c="dimmed">
          {t("reports:historyRollingLoading")}
        </Text>
      )}
      {prior?.error && (
        <Group>
          <Text role="alert">{prior.error}</Text>
          <Button variant="light" onClick={prior.retry}>
            {t("reports:retry")}
          </Button>
        </Group>
      )}
      {model?.selection.rolling &&
        !prior?.loading &&
        !prior?.error &&
        prior?.data !== null &&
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
