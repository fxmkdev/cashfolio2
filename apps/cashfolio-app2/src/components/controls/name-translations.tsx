import {
  ActionIcon,
  Button,
  CloseButton,
  Group,
  Indicator,
  Menu,
  Popover,
  Stack,
  Text,
  TextInput,
  Tooltip,
  type TextInputProps,
} from "@mantine/core";
import {
  IconChevronDown,
  IconLanguage,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useEffect, useRef, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { useBookNames } from "@/book-names-context";
import type { DisplayLanguage } from "@/i18n";
import type { NameTranslations } from "@/shared/name-translations";
import {
  isDisplayLanguage,
  languageNames,
} from "@/shared/users/display-language";
import { RESOURCE_LIMITS } from "@/shared/resources/resource-limits";

const labels = { ...languageNames, es: "Español" };

type Props = TextInputProps & {
  languages?: DisplayLanguage[];
  initialTranslations?: NameTranslations;
  onTranslationsChange: (translations: NameTranslations) => void;
  translationError?: { language: DisplayLanguage };
};

export function TranslatableNameInput({
  languages,
  initialTranslations = {},
  onTranslationsChange,
  translationError,
  disabled,
  value,
  defaultValue,
  onChange,
  error,
  ...input
}: Props) {
  const { t, i18n } = useTranslation("common");
  const book = useBookNames();
  const enabled = languages ?? book.languages;
  const [draftName, setDraftName] = useState(defaultValue ?? "");
  const [values, setValues] = useState(initialTranslations);
  const [opened, setOpened] = useState(false);
  const [menuOpened, setMenuOpened] = useState(false);
  const target = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const fields = useRef<
    Partial<Record<DisplayLanguage, HTMLInputElement | null>>
  >({});
  const added = enabled.filter((language) => values[language] !== undefined);
  const unused = enabled.filter((language) => values[language] === undefined);
  const count = added.filter((language) => values[language]?.trim()).length;
  const canTranslate =
    enabled.length > 1 ||
    enabled.some((language) => initialTranslations[language]);
  const current = isDisplayLanguage(i18n.language) ? i18n.language : undefined;

  useEffect(() => {
    if (translationError && !disabled) {
      setOpened(true);
      fields.current[translationError.language]?.focus();
    }
  }, [translationError, disabled]);

  function toggle(open: boolean) {
    setOpened(open);
    if (!open) setMenuOpened(false);
  }

  function update(language: DisplayLanguage, text?: string) {
    const next = { ...values };
    if (text === undefined) delete next[language];
    else next[language] = text;
    setValues(next);
    onTranslationsChange(next);
  }

  const translations = (
    <Popover
      opened={opened}
      onChange={toggle}
      closeOnEscape={!menuOpened}
      width={340}
      position="bottom-end"
      shadow="md"
      trapFocus
      returnFocus
      withinPortal
      middlewares={{ flip: true, shift: { padding: 12 } }}
    >
      <Popover.Target>
        <ActionIcon
          ref={target}
          aria-label={t("nameTranslations")}
          variant="subtle"
          color={count ? "blue" : "gray"}
          disabled={disabled}
          data-mantine-stop-propagation={opened || undefined}
          onClick={() => toggle(!opened)}
          onKeyDown={(event) => {
            if (event.key === "Escape") toggle(false);
          }}
        >
          <Indicator
            size={14}
            label={count}
            disabled={!count}
            color="blue"
            offset={1}
          >
            <IconLanguage size={18} />
          </Indicator>
        </ActionIcon>
      </Popover.Target>
      <Tooltip
        target={target}
        label={t("nameTranslations")}
        disabled={opened}
      />
      <Popover.Dropdown maw="calc(100vw - 24px)" data-mantine-stop-propagation>
        <Stack gap="sm">
          <Group justify="space-between">
            <Text fw={600} size="sm">
              {t("nameTranslations")}
            </Text>
            <CloseButton
              size="sm"
              aria-label={t("close")}
              data-mantine-stop-propagation
              onClick={() => toggle(false)}
            />
          </Group>
          <Text
            size="xs"
            c="dimmed"
            lineClamp={2}
            style={{ overflowWrap: "anywhere" }}
          >
            {t("translationDefault", { name: value ?? draftName })}
          </Text>
          {added.map((language) => (
            <TranslationRow
              key={language}
              language={language}
              value={values[language]}
              disabled={disabled}
              error={
                translationError?.language === language ? error : undefined
              }
              inputRef={(node) => {
                fields.current[language] = node;
              }}
              onChange={(text) => update(language, text)}
              onRemove={() => {
                update(language);
                requestAnimationFrame(() => addButton.current?.focus());
              }}
            />
          ))}
          {unused.length > 0 && (
            <AddTranslationMenu
              unused={unused}
              disabled={disabled}
              addButton={addButton}
              menuOpened={menuOpened}
              setMenuOpened={setMenuOpened}
              onAdd={(language) => {
                setValues({ ...values, [language]: "" });
                requestAnimationFrame(() => fields.current[language]?.focus());
              }}
            />
          )}
          <Text size="xs" c="dimmed">
            {t("nameFallback")}
          </Text>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );

  return (
    <TextInput
      {...input}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      onChange={(event) => {
        setDraftName(event.currentTarget.value);
        onChange?.(event);
      }}
      error={translationError ? undefined : error}
      rightSection={canTranslate ? translations : undefined}
      rightSectionPointerEvents="all"
      rightSectionWidth={canTranslate ? 44 : undefined}
      description={
        canTranslate && current && values[current]?.trim()
          ? `${labels[current]}: ${values[current].trim()}`
          : undefined
      }
      descriptionProps={{ style: { overflowWrap: "anywhere" } }}
      inputWrapperOrder={["label", "input", "description", "error"]}
    />
  );
}

function TranslationRow({
  language,
  value,
  disabled,
  error,
  inputRef,
  onChange,
  onRemove,
}: {
  language: DisplayLanguage;
  value?: string;
  disabled?: boolean;
  error?: TextInputProps["error"];
  inputRef: Ref<HTMLInputElement>;
  onChange: (text: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("common");
  return (
    <Group gap="xs" align="start" wrap="nowrap">
      <TextInput
        flex={1}
        miw={0}
        label={labels[language]}
        ref={inputRef}
        data-autofocus={error ? true : undefined}
        data-mantine-stop-propagation
        error={error}
        value={value}
        disabled={disabled}
        maxLength={RESOURCE_LIMITS.name}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <ActionIcon
        mt={28}
        variant="subtle"
        color="gray"
        disabled={disabled}
        aria-label={t("removeTranslation", {
          language: labels[language],
        })}
        data-mantine-stop-propagation
        onClick={onRemove}
      >
        <IconTrash size={16} />
      </ActionIcon>
    </Group>
  );
}

function AddTranslationMenu({
  unused,
  disabled,
  addButton,
  menuOpened,
  setMenuOpened,
  onAdd,
}: {
  unused: DisplayLanguage[];
  disabled?: boolean;
  addButton: Ref<HTMLButtonElement>;
  menuOpened: boolean;
  setMenuOpened: (opened: boolean) => void;
  onAdd: (language: DisplayLanguage) => void;
}) {
  const { t } = useTranslation("common");
  return (
    <Menu
      withinPortal={false}
      opened={menuOpened}
      onChange={setMenuOpened}
      position="bottom-start"
      shadow="md"
    >
      <Menu.Target>
        <Button
          ref={addButton}
          variant="subtle"
          size="compact-sm"
          w="fit-content"
          disabled={disabled}
          data-mantine-stop-propagation
          leftSection={<IconPlus size={16} />}
          rightSection={<IconChevronDown size={14} />}
        >
          {t("addTranslation")}
        </Button>
      </Menu.Target>
      <Menu.Dropdown data-mantine-stop-propagation>
        {unused.map((language) => (
          <Menu.Item key={language} onClick={() => onAdd(language)}>
            {labels[language]}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
