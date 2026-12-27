import { reportingGroupingOptions } from "@/shared/reporting/reporting-grouping";
import { useCanEditBook } from "@/components/book-role";
import { useTranslation } from "react-i18next";
import { ReturnBasisSelect } from "@/components/account-returns/return-basis-select";
import { getAccountManagementPath } from "@/shared/accounts/account-presentation";
import {
  Badge,
  Button,
  Checkbox,
  Group,
  Select,
  Tabs,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { IconArrowsMove, IconPlus } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { LinkTab } from "@/components/navigation/link-tab";
import { TopPageHeader } from "@/components/layout/top-page-header";
import type { AccountsPageViewProps } from "./view-types";
import type { ReactNode } from "react";
import classes from "./header.module.css";

type HeaderProps = Pick<
  AccountsPageViewProps,
  | "managementContext"
  | "returnBasis"
  | "onReturnBasisChange"
  | "grouping"
  | "onGroupingChange"
  | "accountBookId"
  | "tab"
  | "showArchived"
  | "onShowArchivedChange"
  | "tabs"
  | "onOpenCreateGroup"
  | "onOpenCreateAccount"
> & {
  organizing?: boolean;
  onOrganize?: () => void;
  organizePending?: boolean;
  organizerActions?: ReactNode;
  managementPending?: boolean;
};
type HeaderOptions = HeaderProps & {
  managementContext: NonNullable<HeaderProps["managementContext"]>;
  grouping: NonNullable<HeaderProps["grouping"]>;
  showArchived: boolean;
  organizing: boolean;
  managementPending: boolean;
};
type HeaderLayoutProps = HeaderOptions & {
  managementTabs: ReactNode;
  managementActions: ReactNode;
};
type ManagementActionProps = Pick<
  HeaderOptions,
  | "managementContext"
  | "grouping"
  | "onOrganize"
  | "organizePending"
  | "accountBookId"
  | "onOpenCreateGroup"
  | "managementPending"
  | "onOpenCreateAccount"
  | "tab"
  | "organizing"
  | "organizerActions"
>;
type CategoriesHeaderProps = Pick<
  HeaderLayoutProps,
  | "managementContext"
  | "managementTabs"
  | "managementActions"
  | "managementPending"
  | "showArchived"
  | "onShowArchivedChange"
>;
type AccountsHeaderProps = Pick<
  HeaderLayoutProps,
  | "organizing"
  | "grouping"
  | "onGroupingChange"
  | "managementActions"
  | "returnBasis"
  | "onReturnBasisChange"
  | "tab"
>;

function ManagementTabs({
  managementContext,
  accountBookId,
  tab,
  showArchived,
  tabs,
}: Pick<
  HeaderOptions,
  "managementContext" | "accountBookId" | "tab" | "showArchived" | "tabs"
>) {
  const { t } = useTranslation("accounts");
  const isCategories = managementContext === "categories";
  const managementPath = getAccountManagementPath(managementContext);
  return (
    <Tabs value={tab} variant={isCategories ? "pills" : "default"}>
      <Tabs.List
        aria-label={isCategories ? t("accounts:categoryType") : undefined}
        mb={isCategories ? undefined : "md"}
      >
        {tabs.map((item) => (
          <LinkTab
            key={item.value}
            value={item.value}
            to={managementPath}
            params={{ accountBookId }}
            search={
              isCategories
                ? { tab: item.value, showArchived }
                : { tab: item.value, mode: "active" }
            }
          >
            {item.value === "BALANCE"
              ? t("navigation:accounts")
              : item.value === "EQUITY-INCOME"
                ? t("income")
                : t("expenses")}
          </LinkTab>
        ))}
      </Tabs.List>
    </Tabs>
  );
}
function ManagementActions(props: ManagementActionProps) {
  const { t } = useTranslation("accounts");
  const isCategories = props.managementContext === "categories";
  return (
    <Group gap={isCategories ? "sm" : "md"}>
      {!isCategories &&
        props.grouping === "accountStructure" &&
        (props.organizing || props.onOrganize) && <ModeAction {...props} />}
      <GroupCreationAction {...props} />
      <Button
        leftSection={<IconPlus size={16} />}
        onClick={props.onOpenCreateAccount}
        disabled={props.managementPending}
      >
        {isCategories
          ? props.tab === "EQUITY-INCOME"
            ? t("common:income")
            : t("common:expense")
          : t("common:addAccount")}
      </Button>
    </Group>
  );
}

function ModeAction({
  organizing,
  organizerActions,
  onOrganize,
  organizePending,
}: Pick<
  ManagementActionProps,
  "organizing" | "organizerActions" | "onOrganize" | "organizePending"
>) {
  const { t } = useTranslation("accounts");
  return (
    <div className={classes.modeAction}>
      {/* Keep Organize's intrinsic width while Done occupies the same slot. */}
      <Button
        className={organizing ? classes.modeSizer : undefined}
        aria-hidden={organizing || undefined}
        tabIndex={organizing ? -1 : undefined}
        variant="default"
        leftSection={<IconArrowsMove size={16} />}
        onClick={onOrganize}
        disabled={organizing || organizePending}
      >
        {t("accounts:organize")}
      </Button>
      {organizing && organizerActions}
    </div>
  );
}
function GroupCreationAction(
  props: Pick<
    HeaderOptions,
    | "managementContext"
    | "grouping"
    | "accountBookId"
    | "onOpenCreateGroup"
    | "managementPending"
  >,
) {
  const { t } = useTranslation("assetClasses");
  return props.managementContext !== "categories" &&
    props.grouping === "assetClass" ? (
    <Button
      renderRoot={(linkProps) => (
        <Link
          {...linkProps}
          to="/$accountBookId/settings/classifications"
          params={{ accountBookId: props.accountBookId }}
        />
      )}
      variant="default"
    >
      {t("manage")}
    </Button>
  ) : (
    <Button
      variant="default"
      leftSection={<IconPlus size={16} />}
      onClick={props.onOpenCreateGroup}
      disabled={props.managementPending}
    >
      {t("common:addGroup")}
    </Button>
  );
}
function CategoriesHeader({
  managementTabs,
  managementActions,
  managementPending,
  showArchived,
  onShowArchivedChange,
}: CategoriesHeaderProps) {
  const { t } = useTranslation("accounts");
  return (
    <>
      <VisuallyHidden component="div">
        <Title order={2}>{t("categories")}</Title>
      </VisuallyHidden>
      <Group justify="space-between" align="center" gap="md" mb="md">
        <Group gap="md">
          {managementTabs}
          <Checkbox
            label={t("common:showArchived")}
            disabled={managementPending}
            checked={showArchived}
            onChange={(event) =>
              onShowArchivedChange?.(event.currentTarget.checked)
            }
          />
        </Group>
        {managementActions}
      </Group>
    </>
  );
}
function AccountsHeader({
  returnBasis = "annualized",
  onReturnBasisChange,
  tab,
  organizing,
  grouping,
  onGroupingChange,
  managementActions,
}: AccountsHeaderProps) {
  const { t } = useTranslation("accounts");
  return (
    <TopPageHeader
      heading={<Title order={2}>{t("navigation:accounts")}</Title>}
      headingAccessory={
        organizing ? (
          <Badge variant="light" size="lg">
            {t("accounts:organizing")}
          </Badge>
        ) : (
          <Group gap="md">
            <AccountsGroupingControl
              grouping={grouping}
              onGroupingChange={onGroupingChange}
            />
            {!tab.startsWith("EQUITY-") && onReturnBasisChange && (
              <ReturnBasisSelect
                value={returnBasis}
                onChange={onReturnBasisChange}
              />
            )}
          </Group>
        )
      }
      actions={managementActions}
    />
  );
}
function AccountsGroupingControl({
  grouping,
  onGroupingChange,
}: Pick<AccountsHeaderProps, "grouping" | "onGroupingChange">) {
  const { t } = useTranslation("reports");
  return (
    <Group gap="xs" wrap="nowrap">
      <Text size="sm">{t("reports:groupByShort")}</Text>
      <Select
        aria-label={t("reports:groupByShort")}
        w={180}
        data={reportingGroupingOptions(t)}
        value={grouping}
        allowDeselect={false}
        onChange={(value) => {
          if (value === "accountStructure" || value === "assetClass")
            onGroupingChange?.(value);
        }}
      />
    </Group>
  );
}
export function AccountsPageHeader(props: HeaderProps) {
  const options: HeaderOptions = {
    ...props,
    managementContext: props.managementContext ?? "accounts",
    grouping: props.grouping ?? "accountStructure",
    showArchived: props.showArchived ?? false,
    organizing: props.organizing ?? false,
    managementPending: props.managementPending ?? false,
  };
  const layout = {
    ...options,
    managementTabs: <ManagementTabs {...options} />,
    managementActions: useCanEditBook() ? (
      <ManagementActions {...options} />
    ) : null,
  };
  return options.managementContext === "categories" ? (
    <CategoriesHeader {...layout} />
  ) : (
    <AccountsHeader {...layout} />
  );
}
