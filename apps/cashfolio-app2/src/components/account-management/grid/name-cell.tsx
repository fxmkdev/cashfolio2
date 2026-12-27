import { useTranslation } from "react-i18next";
import { AccountType } from "@/.prisma-client/enums";
import { Group, Text, Tooltip } from "@mantine/core";
import { IconArchive } from "@tabler/icons-react";
import type {
  ICellRendererParams,
  SuppressKeyboardEventParams,
} from "ag-grid-enterprise";
import { isVirtualArchivedGroup } from "./archived-rows";
import type { AccountsGridRow } from "./rows";

export function suppressAccountNameKeyboardEvent({
  event,
  data,
}: SuppressKeyboardEventParams<AccountsGridRow>): boolean {
  if (
    !isVirtualArchivedGroup(data) ||
    event.key !== "Tab" ||
    !(event.target instanceof HTMLElement)
  )
    return false;
  const cell = event.target.closest<HTMLElement>(".ag-cell");
  const label = cell?.querySelector<HTMLElement>(
    "[data-virtual-archived-label]",
  );
  if (!cell || !label) return false;
  if (event.target === cell && !event.shiftKey) {
    event.preventDefault();
    label.focus();
    return true;
  }
  if (event.target === label && event.shiftKey) {
    event.preventDefault();
    cell.focus();
    return true;
  }
  return false;
}

export function AccountNameCell({
  data,
  value,
  valueFormatted,
}: ICellRendererParams<AccountsGridRow, string>) {
  const { t } = useTranslation("accounts");
  if (!isVirtualArchivedGroup(data))
    return valueFormatted ?? value ?? data?.name ?? null;

  return (
    <Tooltip
      label={
        data && "type" in data && data.type === AccountType.EQUITY
          ? t("archivedCategories")
          : t("archivedGroups")
      }
      events={{ hover: true, focus: true, touch: true }}
    >
      <Group
        component="span"
        gap={6}
        wrap="nowrap"
        c="dimmed"
        display="inline-flex"
        tabIndex={0}
        data-virtual-archived-label
      >
        <IconArchive size={16} aria-hidden="true" />
        <Text component="span" inherit>
          {t("common:archived")}
        </Text>
      </Group>
    </Tooltip>
  );
}
