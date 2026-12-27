import {
  MantineThemeProvider,
  Modal,
  Notification,
  TreeSelect,
} from "@mantine/core";
import { Calendar, DatesProvider, DateInput } from "@mantine/dates";
import "dayjs/locale/de";
import "dayjs/locale/es";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

export function LocalizedControls({ children }: { children: ReactNode }) {
  const { t, i18n } = useTranslation("calendar");
  const theme = useMemo(() => {
    const closeButtonProps = { "aria-label": t("common:close") };
    return {
      components: {
        Calendar: Calendar.extend({
          defaultProps: {
            ariaLabels: {
              // Keep the visible month and year as the level button's accessible name.
              previousMonth: t("previousMonth"),
              nextMonth: t("nextMonth"),
              previousYear: t("previousYear"),
              nextYear: t("nextYear"),
              previousDecade: t("previousDecade"),
              nextDecade: t("nextDecade"),
            },
          },
        }),
        DateInput: DateInput.extend({
          defaultProps: {
            clearButtonProps: { "aria-label": t("common:clearSelection") },
          },
        }),
        TreeSelect: TreeSelect.extend({
          defaultProps: {
            chevronAriaLabels: {
              expand: t("common:expandBranch"),
              collapse: t("common:collapseBranch"),
            },
          },
        }),
        Modal: Modal.extend({ defaultProps: { closeButtonProps } }),
        Notification: Notification.extend({
          defaultProps: { closeButtonProps },
        }),
      },
    };
  }, [t]);

  return (
    <MantineThemeProvider theme={theme}>
      <DatesProvider settings={{ locale: i18n.language }}>
        {children}
      </DatesProvider>
    </MantineThemeProvider>
  );
}
