import { useCanEditBook } from "@/components/book-role";
import {
  ActionIcon,
  Button,
  Menu,
  Tooltip,
  type MenuItemProps,
} from "@mantine/core";
import {
  IconBook2,
  IconCheck,
  IconChevronDown,
  IconPlus,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { createLink } from "@tanstack/react-router";
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type MouseEvent,
} from "react";
import type { UserAccountBookOption } from "@/server/home";
import { markPendingAccountBookSwitch } from "./-account-book-switch-notification";
import { SIDEBAR_WIDTH } from "@/components/layout/sidebar-dimensions";
import type { AccountsMode, TabValue } from "@/shared/accounts/account-tabs";

const MenuItemLinkBase = forwardRef<
  HTMLAnchorElement,
  Omit<MenuItemProps, "component"> & ComponentPropsWithoutRef<"a">
>(function MenuItemLinkBase(props, ref) {
  return <Menu.Item ref={ref} {...props} component="a" />;
});

const LinkMenuItem = createLink(MenuItemLinkBase);

const triggerLabelStyle = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const;

type AccountBookSwitcherMenuProps = {
  accountBookId: string;
  accountBooks: UserAccountBookOption[];
  accountsTab: TabValue;
  accountsMode: AccountsMode;
  createNewReturnTo: string;
  collapsed?: boolean;
};

function handleAccountBookSwitchClick(
  event: MouseEvent<HTMLAnchorElement>,
  accountBook: UserAccountBookOption,
) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  markPendingAccountBookSwitch({
    accountBookId: accountBook.id,
    accountBookName: accountBook.name,
  });
}

export function AccountBookSwitcherMenu({
  accountBookId,
  accountBooks,
  accountsTab,
  accountsMode,
  createNewReturnTo,
  collapsed = false,
}: AccountBookSwitcherMenuProps) {
  const { t } = useTranslation("navigation");
  const canEdit = useCanEditBook();
  const bookName =
    accountBooks.find((accountBook) => accountBook.id === accountBookId)
      ?.name ?? accountBookId;

  const currentAccountBookName = canEdit
    ? bookName
    : t("viewerBook", { name: bookName });
  return (
    <Menu position="bottom-start" width={collapsed ? SIDEBAR_WIDTH : "target"}>
      <Menu.Target>
        {collapsed ? (
          <Tooltip label={currentAccountBookName} position="right">
            <ActionIcon
              aria-label={t("switchBook", { name: currentAccountBookName })}
              size="lg"
              variant="default"
            >
              <IconBook2 size={18} />
            </ActionIcon>
          </Tooltip>
        ) : (
          <Button
            variant="default"
            rightSection={<IconChevronDown size={16} />}
            fullWidth
          >
            <span style={triggerLabelStyle}>{currentAccountBookName}</span>
          </Button>
        )}
      </Menu.Target>
      <Menu.Dropdown style={{ maxWidth: collapsed ? SIDEBAR_WIDTH : "100%" }}>
        {accountBooks.map((accountBook) => {
          const isCurrentBook = accountBook.id === accountBookId;

          if (isCurrentBook) {
            return (
              <LinkMenuItem
                key={accountBook.id}
                leftSection={<IconCheck size={16} />}
                to="/$accountBookId/accounts"
                params={{ accountBookId }}
                search={{ tab: accountsTab, mode: accountsMode }}
              >
                {accountBook.name}
              </LinkMenuItem>
            );
          }

          return (
            <LinkMenuItem
              key={accountBook.id}
              to="/$accountBookId"
              params={{ accountBookId: accountBook.id }}
              onClick={(event) =>
                handleAccountBookSwitchClick(event, accountBook)
              }
            >
              {accountBook.name}
            </LinkMenuItem>
          );
        })}
        <Menu.Divider />
        <LinkMenuItem
          leftSection={<IconPlus size={16} />}
          to="/account-books/new"
          search={{ returnTo: createNewReturnTo }}
        >
          {t("createNew")}
        </LinkMenuItem>
      </Menu.Dropdown>
    </Menu>
  );
}
