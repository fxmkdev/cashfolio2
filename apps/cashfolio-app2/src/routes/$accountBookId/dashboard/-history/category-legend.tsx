import {
  Button,
  ColorSwatch,
  Group,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import { formatHistoryActual } from "./summary";
import type { CategoryModel } from "./category-series";
import styles from "./card.module.css";

export type BreakdownDisplay = CategoryModel & {
  colors: string[];
  label: (option?: HistoryScopeOption) => string;
  drill: (option: HistoryScopeOption) => void;
};

export function CategoryLegend({
  model,
  period,
  currency,
}: {
  model: BreakdownDisplay;
  period?: string;
  currency: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");
  const [expanded, setExpanded] = useState(false);
  const row = period ? model.rows.get(period) : undefined;
  const other = model.series.find((s) => !s.option);
  const amount = (id: string) =>
    row &&
    formatHistoryActual(row[id]?.amount ?? 0, row[id]?.issue, currency, t);
  return (
    <Stack gap="xs">
      <Group gap="xs">
        {model.series.map(({ key, slot, option }) => (
          <Button
            key={option?.value ?? key}
            variant="default"
            size="xs"
            h="auto"
            py={6}
            classNames={{ label: styles.legendLabel }}
            leftSection={<ColorSwatch size={12} color={model.colors[slot]} />}
            rightSection={
              !option && expanded ? (
                <IconChevronDown size={14} />
              ) : (
                <IconChevronRight size={14} />
              )
            }
            aria-expanded={option ? undefined : expanded}
            onClick={() =>
              option ? model.drill(option) : setExpanded(!expanded)
            }
          >
            {model.label(option)}
            {row && " · " + amount(key)}
          </Button>
        ))}
      </Group>
      {expanded && other && (
        <Stack gap={0} pl="sm">
          {other.members.map((option) => (
            <UnstyledButton
              key={option.value}
              className={styles.child}
              onClick={() => model.drill(option)}
            >
              <Group gap="xs" wrap="nowrap">
                <Text size="sm" flex={1} style={{ overflowWrap: "anywhere" }}>
                  {model.label(option)}
                </Text>
                {row && <Text size="sm">{amount(option.value)}</Text>}
                <IconChevronRight size={14} />
              </Group>
            </UnstyledButton>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
