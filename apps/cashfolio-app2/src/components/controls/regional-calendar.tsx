import { MantineThemeProvider } from "@mantine/core";
import { Calendar, DatesProvider } from "@mantine/dates";
import { useMemo, type ReactNode } from "react";
import type { UserLocale } from "@/user-locale";

// Keep server and browser layout identical even without Intl.Locale.getWeekInfo.
// The test checks every supported locale against Node's week data.
const sundayFirst = new Set<UserLocale>([
  "en-CA",
  "fr-CA",
  "en-HK",
  "en-IN",
  "ja-JP",
  "en-SG",
  "es-CO",
  "es-DO",
  "es-SV",
  "es-GT",
  "es-HN",
  "es-MX",
  "es-NI",
  "es-PA",
  "es-PY",
  "es-PE",
  "es-PR",
  "es-VE",
  "en-US",
]);

export function firstDayOfWeek(locale: UserLocale) {
  return sundayFirst.has(locale) ? 0 : 1;
}

function calendarTheme(locale: UserLocale) {
  // Mantine passes YYYY-MM-DD. Format in UTC so the displayed day never shifts.
  function label(options: Intl.DateTimeFormatOptions) {
    const formatter = new Intl.DateTimeFormat(locale, {
      ...options,
      timeZone: "UTC",
    });
    return (date: string) => formatter.format(new Date(date));
  }

  return {
    components: {
      Calendar: Calendar.extend({
        defaultProps: {
          monthLabelFormat: label({ month: "long", year: "numeric" }),
          monthsListFormat: label({ month: "short" }),
          weekdayFormat: label({ weekday: "short" }),
          getDayAriaLabel: label({ dateStyle: "long" }),
        },
      }),
    },
  };
}

export function RegionalCalendar({
  locale,
  children,
}: {
  locale: UserLocale;
  children: ReactNode;
}) {
  const theme = useMemo(() => calendarTheme(locale), [locale]);
  return (
    <MantineThemeProvider theme={theme}>
      <DatesProvider
        settings={{ locale, firstDayOfWeek: firstDayOfWeek(locale) }}
      >
        {children}
      </DatesProvider>
    </MantineThemeProvider>
  );
}
