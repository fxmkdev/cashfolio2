import { useTranslation } from "react-i18next";
import { isAccountGroupCompatible } from "@/shared/accounts/account-presentation";
import {
  isBalanceAccount,
  isCategoryAccount,
} from "@/shared/accounts/account-presentation";
import { type EditAccountModalProps } from "./types";
import {
  Unit,
  AccountType,
  EquityAccountSubtype,
} from "../../.prisma-client/enums";
import { isAccountGroupCompatibleWithAccountCashRules } from "./account-cash-form-rules";
import {
  Modal,
  Stack,
  Grid,
  TextInput,
  Select,
  NumberInput,
  Group,
  Tooltip,
  Checkbox,
  Button,
  Accordion,
} from "@mantine/core";
import { GroupTreeSelect } from "../account-tree/group-tree-select";
import { FormattedNumberInput } from "../controls/formatted-number-input";
import { CurrencySelect, CryptocurrencySelect } from "../controls/unit-select";
import { Fragment } from "react/jsx-runtime";
import { StatementImportCsvFormatField } from "./statement-import-csv-format-field";
import { MutationSubmitFeedback } from "../dialogs/mutation-submit-feedback";
import { useEditAccountModalController } from "./controller";
import { AssetClassField } from "./asset-class-field";
import { TrackingMethodField } from "./tracking-method-field";

export function EditAccountModal(props: EditAccountModalProps) {
  const {
    opened,
    onExitTransitionEnd,
    accountGroups,
    onRefreshConstraints,
    initialValues,
    unitUsage,
  } = props;
  const {
    form,
    submitState,
    isSubmitting,
    isEdit,
    statementImportCsvFormatInputId,
    statementImportSettingsOpened,
    setStatementImportSettingsOpened,
    unit,
    type,
    equityAccountSubtype,
    canMarkAsCashAccount,
    cashAccountEditable,
    cashAccountDisabledReason,
    cashAccountValue,
    unitIdentityDisabled,
    handleClose,
    handleSubmit,
  } = useEditAccountModalController(props);
  const { t } = useTranslation("accounts");
  const isCategory = isCategoryAccount({ type, equityAccountSubtype });
  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      onExitTransitionEnd={onExitTransitionEnd}
      closeOnEscape={!isSubmitting}
      closeOnClickOutside={!isSubmitting}
      withCloseButton={!isSubmitting}
      title={
        isCategory
          ? isEdit
            ? t("editCategory")
            : t("newCategory")
          : isEdit
            ? t("editAccount")
            : t("newAccount")
      }
      closeButtonProps={{ "aria-label": t("common:close") }}
      size="lg"
    >
      <form onSubmit={handleSubmit}>
        <Stack gap="xl">
          <Grid>
            <Grid.Col span={{ base: 12, sm: isCategory ? 6 : 12 }}>
              <TextInput
                label={t("organize:name")}
                name="name"
                withAsterisk
                placeholder={
                  isCategory
                    ? equityAccountSubtype === EquityAccountSubtype.INCOME
                      ? t("accounts:salary")
                      : t("accounts:groceries")
                    : t("accounts:checking")
                }
                {...form.getInputProps("name")}
              />
            </Grid.Col>
            {isCategory && (
              <Grid.Col span={{ base: 12, sm: 6 }}>
                <Select
                  label={t("common:type")}
                  withAsterisk
                  withAlignedLabels
                  allowDeselect={false}
                  disabled
                  data={[
                    {
                      group: t("organize:categoriesLabel"),
                      items: [
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.INCOME}`,
                          label: t("accounts:income"),
                        },
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.EXPENSE}`,
                          label: t("accounts:expense"),
                        },
                      ],
                    },
                    {
                      group: t("accounts:system"),
                      items: [
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.OPENING_BALANCES}`,
                          label: t("accounts:openingBalances"),
                        },
                      ],
                    },
                  ]}
                  {...form.getInputProps("typeDescriptor")}
                />
              </Grid.Col>
            )}
            <Grid.Col span={{ base: 12, sm: 9 }}>
              <GroupTreeSelect
                label={
                  isCategory ? t("common:categoryGroup") : t("common:group")
                }
                searchable
                clearable
                groups={accountGroups.filter(
                  (g) =>
                    isAccountGroupCompatible(
                      { type, equityAccountSubtype },
                      g,
                    ) &&
                    isAccountGroupCompatibleWithAccountCashRules({
                      accountType: type,
                      accountUnit: unit,
                      group: g,
                    }),
                )}
                {...form.getInputProps("groupId")}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 3 }}>
              <NumberInput
                label={t("accounts:sort")}
                allowDecimal={false}
                {...form.getInputProps("sortOrder")}
              />
            </Grid.Col>
            {isBalanceAccount({ type }) && (
              <>
                <Grid.Col
                  span={{ base: 12, sm: unit === Unit.SECURITY ? 3 : 4 }}
                >
                  <Select
                    label={t("accounts:unit")}
                    withAsterisk
                    withAlignedLabels
                    allowDeselect={false}
                    data={[
                      { value: Unit.CURRENCY, label: t("accounts:currency") },
                      {
                        value: Unit.CRYPTOCURRENCY,
                        label: t("accounts:crypto"),
                      },
                      { value: Unit.SECURITY, label: t("securities:security") },
                    ]}
                    disabled={unitIdentityDisabled}
                    {...form.getInputProps("unit")}
                  />
                </Grid.Col>
                {unit === Unit.CURRENCY ? (
                  <Grid.Col span={{ base: 12, sm: 8 }} key={Unit.CURRENCY}>
                    <CurrencySelect
                      label={t("accounts:currency")}
                      withAsterisk
                      withAlignedLabels
                      unitUsage={unitUsage}
                      selectedCurrency={initialValues?.currency}
                      compactLabels={false}
                      disabled={unitIdentityDisabled}
                      {...form.getInputProps("currency")}
                    />
                  </Grid.Col>
                ) : unit === Unit.CRYPTOCURRENCY ? (
                  <Grid.Col
                    span={{ base: 12, sm: 8 }}
                    key={Unit.CRYPTOCURRENCY}
                  >
                    <CryptocurrencySelect
                      label={t("accounts:crypto")}
                      withAsterisk
                      withAlignedLabels
                      unitUsage={unitUsage}
                      selectedCryptocurrency={initialValues?.cryptocurrency}
                      compactLabels={false}
                      disabled={unitIdentityDisabled}
                      {...form.getInputProps("cryptocurrency")}
                    />
                  </Grid.Col>
                ) : unit === Unit.SECURITY ? (
                  <Fragment key={Unit.SECURITY}>
                    <Grid.Col span={{ base: 12, sm: 3 }}>
                      <TextInput
                        label={t("securities:symbol")}
                        withAsterisk
                        disabled={unitIdentityDisabled}
                        {...form.getInputProps("symbol")}
                      />
                    </Grid.Col>
                    <Grid.Col span={{ base: 12, sm: 6 }}>
                      <CurrencySelect
                        label={t("accounts:trade")}
                        withAsterisk
                        withAlignedLabels
                        unitUsage={unitUsage}
                        selectedCurrency={initialValues?.tradeCurrency}
                        compactLabels={false}
                        disabled={unitIdentityDisabled}
                        {...form.getInputProps("tradeCurrency")}
                      />
                    </Grid.Col>
                  </Fragment>
                ) : null}
                {unit === Unit.CURRENCY && (
                  <Grid.Col span={12}>
                    <TrackingMethodField
                      key={form.key("trackingMethod")}
                      {...form.getInputProps("trackingMethod")}
                    />
                  </Grid.Col>
                )}
                {canMarkAsCashAccount ? (
                  <Grid.Col span={12}>
                    <Tooltip
                      label={cashAccountDisabledReason}
                      disabled={cashAccountEditable}
                    >
                      <span style={{ display: "inline-flex" }}>
                        <Checkbox
                          label={t("accounts:cashFlow")}
                          checked={cashAccountValue}
                          disabled={!cashAccountEditable}
                          onChange={(event) =>
                            form.setFieldValue(
                              "isCashAccount",
                              event.currentTarget.checked,
                            )
                          }
                        />
                      </span>
                    </Tooltip>
                  </Grid.Col>
                ) : null}
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <FormattedNumberInput
                    label={t("accounts:opening")}
                    description={t("accounts:openingHint")}
                    inputWrapperOrder={[
                      "label",
                      "input",
                      "description",
                      "error",
                    ]}
                    hideControls
                    {...form.getInputProps("openingBalance")}
                  />
                </Grid.Col>
                <Grid.Col span={{ base: 12, sm: 6 }}>
                  <AssetClassField
                    key={form.key("assetClassId")}
                    {...form.getInputProps("assetClassId")}
                  />
                </Grid.Col>
              </>
            )}
          </Grid>
          {isBalanceAccount({ type }) && (
            <Accordion
              variant="separated"
              keepMounted
              value={statementImportSettingsOpened ? "statement-import" : null}
              onChange={(value) =>
                setStatementImportSettingsOpened(value === "statement-import")
              }
            >
              <Accordion.Item value="statement-import">
                <Accordion.Control>{t("csvFormat:settings")}</Accordion.Control>
                <Accordion.Panel>
                  <StatementImportCsvFormatField
                    key={form.key("statementImportCsvFormat")}
                    inputId={statementImportCsvFormatInputId}
                    inputProps={form.getInputProps("statementImportCsvFormat")}
                  />
                </Accordion.Panel>
              </Accordion.Item>
            </Accordion>
          )}
          <MutationSubmitFeedback
            state={submitState}
            onRefreshConstraints={onRefreshConstraints}
          />
          <Group justify="end">
            <Button
              variant="subtle"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              variant="filled"
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting}
            >
              {isEdit ? t("userSettings:save") : t("onboarding:create")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
