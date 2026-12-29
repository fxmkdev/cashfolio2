import {
  Badge,
  Checkbox,
  Combobox,
  Group,
  Kbd,
  Text,
  useComboboxContext,
} from "@mantine/core";
import { useDidUpdate } from "@mantine/hooks";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function ArchivedBadge() {
  const { t } = useTranslation("common");
  return (
    <Badge component="span" size="xs" color="gray" variant="light">
      {t("archived")}
    </Badge>
  );
}

export function ArchivedAccountLabel({ children }: { children: ReactNode }) {
  return (
    <Group
      component="span"
      gap="xs"
      wrap="nowrap"
      justify="space-between"
      w="100%"
      h="100%"
    >
      <Text component="span" size="sm" c="dimmed" truncate>
        {children}
      </Text>
      <ArchivedBadge />
    </Group>
  );
}

export function ArchiveFooter({
  checked,
  matchCount,
  onToggle,
}: {
  checked: boolean;
  matchCount: number;
  onToggle: () => void;
}) {
  const { t } = useTranslation("common");
  const { store } = useComboboxContext();
  // React preserves the highlighted row by ID. Mantine handles Enter by index,
  // so reconcile that index after inserting or removing archived rows.
  useDidUpdate(() => {
    store.updateSelectedOptionIndex("selected", { scrollIntoView: true });
  }, [checked]);

  return (
    <Combobox.Footer>
      <Group px="xs" py={4} gap="xs" justify="space-between">
        <Checkbox
          size="xs"
          aria-keyshortcuts="Alt+A"
          label={`${t("showArchived")} (${matchCount})`}
          attributes={{
            label: {
              onClick: (event: MouseEvent<HTMLLabelElement>) => {
                // Native label activation focuses the checkbox and closes the picker.
                event.preventDefault();
                onToggle();
              },
            },
          }}
          checked={checked}
          onChange={onToggle}
        />
        <Kbd size="xs">Alt+A</Kbd>
      </Group>
    </Combobox.Footer>
  );
}
