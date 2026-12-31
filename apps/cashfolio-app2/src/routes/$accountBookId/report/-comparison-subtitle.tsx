import {
  ActionIcon,
  Group,
  Popover,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { summaryComparisons } from "./-summary-comparisons";
import classes from "./-selector/-report-header.module.css";

export function ComparisonSubtitle({
  comparisons,
  mode,
}: {
  comparisons: ReturnType<typeof summaryComparisons>;
  mode: "average" | "previous";
}) {
  const { t } = useTranslation("reports");
  const { caption, explanation, ranges, closingDate } = comparisons;
  const trigger = useRef<HTMLButtonElement>(null);
  const label = t("reports:comparisonHelp");

  return (
    <Group gap={4} wrap="nowrap">
      <Text
        role="status"
        c="dimmed"
        size="sm"
        className={
          closingDate && ranges.length ? classes.fullCaption : undefined
        }
      >
        {caption}
      </Text>
      {closingDate && ranges.length > 0 && (
        <Text role="status" size="sm" className={classes.mobile}>
          {mode === "average"
            ? t("historicalAverage")
            : t("calendar:previousPeriod")}
        </Text>
      )}
      {closingDate && (
        <Popover
          width="min(22rem, calc(100vw - 24px))"
          position="bottom-start"
          withArrow
          shadow="md"
          trapFocus
          returnFocus
          middlewares={{ flip: true, shift: { padding: 12 } }}
        >
          <Popover.Target>
            <ActionIcon
              ref={trigger}
              aria-label={label}
              size="sm"
              variant="subtle"
            >
              <IconInfoCircle size={16} />
            </ActionIcon>
          </Popover.Target>
          <Tooltip target={trigger} label={label} />
          <Popover.Dropdown>
            <Stack
              gap="xs"
              mah="55dvh"
              style={{ overflow: "auto" }}
              tabIndex={0}
              data-autofocus
            >
              {ranges.length > 0 && (
                <>
                  <Text size="sm" fw={500}>
                    {caption}
                  </Text>
                  <Text size="sm">{explanation}</Text>
                  <Stack gap={2}>
                    {ranges.map((range) => (
                      <Text key={range} size="sm" fw={500}>
                        {range}
                      </Text>
                    ))}
                  </Stack>
                </>
              )}
              <Text size="sm">
                {t("reports:comparisonBalances", { date: closingDate })}
              </Text>
            </Stack>
          </Popover.Dropdown>
        </Popover>
      )}
    </Group>
  );
}
