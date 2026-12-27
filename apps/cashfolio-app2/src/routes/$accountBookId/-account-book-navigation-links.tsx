import { Divider, Stack, Text, Tooltip } from "@mantine/core";
import {
  IconAdjustments,
  IconReceipt,
  IconCalendarMonth,
  IconChartBar,
  IconChartLine,
  IconListDetails,
  IconSettings,
} from "@tabler/icons-react";
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { LinkNavLink } from "@/components/navigation/link-nav-link";
import type { AccountBookSection, AccountsLinkSearch } from "./-route-helpers";

type AccountBookNavigationLink = {
  section: Exclude<AccountBookSection, "user-settings"> | "admin";
  label: string;
  icon: (size: number) => ReactNode;
};

const navigationLinks: AccountBookNavigationLink[] = [
  {
    section: "accounts",
    label: "Accounts",
    icon: (size) => <IconListDetails size={size} />,
  },
  {
    section: "transactions",
    label: "Transactions",
    icon: (size) => <IconReceipt size={size} />,
  },
  {
    section: "report",
    label: "Report",
    icon: (size) => <IconCalendarMonth size={size} />,
  },
  {
    section: "history",
    label: "History",
    icon: (size) => <IconChartBar size={size} />,
  },
  {
    section: "settings",
    label: "Settings",
    icon: (size) => <IconSettings size={size} />,
  },
];

const toolNavigationLinks: AccountBookNavigationLink[] = [
  {
    section: "securities",
    label: "Security Search",
    icon: (size) => <IconChartLine size={size} />,
  },
];

const adminNavigationLinks: AccountBookNavigationLink[] = [
  {
    section: "admin",
    label: "Admin",
    icon: (size) => <IconAdjustments size={size} />,
  },
];

type AccountBookNavigationLinksProps = {
  accountBookId: string;
  activeSection: AccountBookSection | null;
  accountsLinkSearch: AccountsLinkSearch;
  collapsed: boolean;
  onNavigate: () => void;
  periodLinkSearch: {
    period?: string;
  };
};

export function AccountBookNavigationLinks(
  props: AccountBookNavigationLinksProps,
) {
  return <AccountBookNavigationLinkList {...props} links={navigationLinks} />;
}

export function AccountBookFooterNavigationLinks({
  canAccessAdmin,
  ...props
}: AccountBookNavigationLinksProps & { canAccessAdmin: boolean }) {
  return (
    <>
      <Stack gap="xs" role="group" aria-label="Tools">
        <Text
          c="dimmed"
          fw={600}
          px="xs"
          size="xs"
          hiddenFrom={props.collapsed ? "sm" : undefined}
        >
          Tools
        </Text>
        <AccountBookNavigationLinkList {...props} links={toolNavigationLinks} />
      </Stack>
      <Divider />
      {canAccessAdmin ? (
        <AccountBookNavigationLinkList
          {...props}
          links={adminNavigationLinks}
        />
      ) : null}
    </>
  );
}

function AccountBookNavigationLinkList({
  collapsed,
  links,
  ...props
}: AccountBookNavigationLinksProps & { links: AccountBookNavigationLink[] }) {
  return (
    <>
      <Stack gap="xs" hiddenFrom={collapsed ? "sm" : undefined}>
        {links.map((link) => (
          <AccountBookNavigationLinkItem
            key={link.section}
            {...props}
            link={link}
          />
        ))}
      </Stack>
      {collapsed ? (
        <Stack align="center" gap="xs" visibleFrom="sm">
          {links.map((link) => (
            <Tooltip key={link.section} label={link.label} position="right">
              <AccountBookNavigationLinkItem {...props} collapsed link={link} />
            </Tooltip>
          ))}
        </Stack>
      ) : null}
    </>
  );
}

type AccountBookNavigationLinkItemOwnProps = {
  accountBookId: string;
  activeSection: AccountBookSection | null;
  accountsLinkSearch: AccountsLinkSearch;
  collapsed?: boolean;
  link: AccountBookNavigationLink;
  onNavigate: () => void;
  periodLinkSearch: {
    period?: string;
  };
};

type AccountBookNavigationLinkItemProps =
  AccountBookNavigationLinkItemOwnProps &
    Pick<
      ComponentPropsWithoutRef<"a">,
      | "aria-describedby"
      | "className"
      | "onBlur"
      | "onFocus"
      | "onMouseEnter"
      | "onMouseLeave"
      | "onMouseMove"
      | "onPointerEnter"
      | "onPointerLeave"
      | "onTouchStart"
      | "style"
      | "tabIndex"
    >;

const AccountBookNavigationLinkItem = forwardRef<
  HTMLAnchorElement,
  AccountBookNavigationLinkItemProps
>(function AccountBookNavigationLinkItem(
  {
    accountBookId,
    activeSection,
    accountsLinkSearch,
    collapsed = false,
    link,
    onNavigate,
    periodLinkSearch,
    ...triggerProps
  },
  ref,
) {
  const sharedProps = {
    ...triggerProps,
    "aria-label": collapsed ? link.label : undefined,
    active: activeSection === link.section,
    label: collapsed ? "" : link.label,
    leftSection: link.icon(collapsed ? 18 : 16),
    onClick: onNavigate,
    ref,
    styles: collapsed
      ? {
          root: { justifyContent: "center", width: 40 },
          section: { marginInlineEnd: 0 },
        }
      : undefined,
  };

  switch (link.section) {
    case "accounts":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/accounts"
          params={{ accountBookId }}
          search={accountsLinkSearch}
        />
      );
    case "transactions":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/transactions"
          params={{ accountBookId }}
          search={periodLinkSearch}
        />
      );
    case "report":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/report"
          params={{ accountBookId }}
          search={periodLinkSearch}
        />
      );
    case "history":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/history"
          params={{ accountBookId }}
        />
      );
    case "securities":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/securities"
          params={{ accountBookId }}
        />
      );
    case "settings":
      return (
        <LinkNavLink
          {...sharedProps}
          to="/$accountBookId/settings"
          params={{ accountBookId }}
        />
      );
    case "admin":
      return <LinkNavLink {...sharedProps} to="/admin" />;
    default:
      return assertNever(link.section);
  }
});

function assertNever(value: never): never {
  throw new Error(`Unhandled account book navigation section: ${value}`);
}
