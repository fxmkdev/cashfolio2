import { Group, Text, UnstyledButton } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import classes from "./period-filter-action.module.css";

export function PeriodChoice({
  label,
  dates,
  selected,
  onClick,
  autoFocus,
}: {
  label: string;
  dates?: string;
  selected: boolean;
  onClick: () => void;
  autoFocus?: boolean;
}) {
  return (
    <UnstyledButton
      data-autofocus={selected || undefined}
      aria-label={label}
      aria-description={dates}
      autoFocus={autoFocus}
      className={classes.choice}
      aria-pressed={selected}
      onClick={onClick}
    >
      <Text span size="sm" fw={500}>
        {label}
      </Text>
      <Group gap={4} wrap="nowrap" justify="flex-end">
        <Text span size="xs" ta="right" c={selected ? undefined : "dimmed"}>
          {dates}
        </Text>
        {selected && <IconCheck size={16} />}
      </Group>
    </UnstyledButton>
  );
}
