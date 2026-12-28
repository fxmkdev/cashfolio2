/// <reference lib="esnext.intl" />
import { MantineProvider } from "@mantine/core";
import { Calendar, MonthPicker } from "@mantine/dates";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createAppI18n } from "@/i18n";
import { SUPPORTED_USER_LOCALES } from "@/user-locale";
import { UserLocaleProvider } from "@/user-locale-context";
import { LocalizedControls } from "./localized-controls";
import { firstDayOfWeek } from "./regional-calendar";

test.each(SUPPORTED_USER_LOCALES)("week start matches %s", (locale) => {
  // Intl uses 7 for Sunday, Mantine uses 0.
  expect(firstDayOfWeek(locale)).toBe(
    new Intl.Locale(locale).getWeekInfo().firstDay % 7,
  );
});

test.each([
  ["en-US", "March 2026", "Mar", "Sun", "March 1, 2026"],
  ["de-CH", "März 2026", "Mär", "Mo", "23. Februar 2026"],
  ["ja-JP", "2026年3月", "3月", "日", "2026年3月1日"],
] as const)(
  "renders %s dates and week layout with English controls",
  (locale, heading, month, weekday, firstDate) => {
    // March 2026 begins on Sunday, so Monday-first grids start in February.
    const html = renderToStaticMarkup(
      <MantineProvider>
        <I18nextProvider i18n={createAppI18n("en")}>
          <LocalizedControls>
            <UserLocaleProvider locale={locale}>
              <Calendar date="2026-03-01" />
              <MonthPicker date="2026-03-01" />
            </UserLocaleProvider>
          </LocalizedControls>
        </I18nextProvider>
      </MantineProvider>,
    );
    expect(html).toContain('aria-label="Next Month"');
    expect(html).toContain(`>${heading}<`);
    expect(html).toContain(`>${month}<`);
    expect(html.match(/<th\b[^>]*>([^<]+)/)?.[1]).toBe(weekday);
    expect(html.match(/<tbody\b.*?aria-label="([^"]+)"/)?.[1]).toBe(firstDate);
  },
);
