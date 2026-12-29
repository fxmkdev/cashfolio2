import { useCallback, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { AccountType } from "@/.prisma-client/enums";
import { Group, Text, Tooltip } from "@mantine/core";
import { IconAlertTriangle, IconArchive } from "@tabler/icons-react";
import type {
  ICellRendererParams,
  SuppressKeyboardEventParams,
} from "ag-grid-enterprise";
import { isVirtualArchivedGroup } from "./archived-rows";
import { countArchivedBalances } from "./archived-balance";
import type { AccountsGridRow } from "./rows";

export function suppressAccountNameKeyboardEvent({
  event,
}: SuppressKeyboardEventParams<AccountsGridRow>): boolean {
  if (event.key !== "Tab" || !(event.target instanceof HTMLElement))
    return false;
  const cell = event.target.closest<HTMLElement>(".ag-cell");
  if (!cell) return false;
  const stops = [
    cell,
    ...cell.querySelectorAll<HTMLElement>(
      "[data-virtual-archived-label], [data-balance-warning]",
    ),
  ];
  const index = stops.indexOf(event.target);
  const next = stops[index + (event.shiftKey ? -1 : 1)];
  if (index < 0 || !next) return false;
  event.preventDefault();
  next.focus();
  return true;
}

export function AccountNameCell({
  api,
  node,
  data,
  value,
  valueFormatted,
}: ICellRendererParams<AccountsGridRow, string>) {
  const { t } = useTranslation("accounts");
  // Filters and expansion can change the count without changing the name.
  const subscribe = useCallback(
    (notify: () => void) => {
      api.addEventListener("modelUpdated", notify);
      return () => {
        if (!api.isDestroyed()) api.removeEventListener("modelUpdated", notify);
      };
    },
    [api],
  );
  const count = useSyncExternalStore(subscribe, () =>
    node.expanded ? 0 : countArchivedBalances(node),
  );
  const name = isVirtualArchivedGroup(data) ? (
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
  ) : (
    (valueFormatted ?? value ?? data?.name ?? null)
  );
  if (!count) return name;
  const isAccount = data?.rowType === "account";
  const message = isAccount
    ? t("archivedBalance")
    : t("archivedBalanceCount", { count });
  return (
    <Group component="span" gap={6} wrap="nowrap">
      <Text component="span" inherit truncate>
        {name}
      </Text>
      <Tooltip
        label={message}
        events={{ hover: true, focus: true, touch: true }}
      >
        <Group
          component="span"
          gap={4}
          wrap="nowrap"
          c="yellow.8"
          style={{ flexShrink: 0 }}
          role="img"
          aria-label={message}
          tabIndex={0}
          data-balance-warning
        >
          <IconAlertTriangle size={16} aria-hidden="true" />
          {!isAccount && count}
        </Group>
      </Tooltip>
    </Group>
  );
}
