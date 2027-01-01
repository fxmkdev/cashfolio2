import { expect, test } from "vitest";
import { createAppI18n } from "@/i18n";
import { formatDocumentTitle } from "@/shared/navigation/document-title";
import { getReportPeriodLabel } from "./-period-label";

test.each([
  ["en", "12 Months"],
  ["de", "12 Monate"],
] as const)(
  "uses the %s display language for the empty Report title and breadcrumb",
  (language, expected) => {
    const { t } = createAppI18n(language);
    const label = getReportPeriodLabel(null, t);
    expect(label).toBe(expected);
    expect(formatDocumentTitle(label)).toBe(`${expected} · Cashfolio`);
  },
);

test("distinguishes empty multi-year direct links from 12 Months", () => {
  expect(getReportPeriodLabel(null, createAppI18n("en").t, true)).toBe(
    "No complete years yet",
  );
});

test.each([
  ["en", "No completed days yet"],
  ["de", "Noch keine abgeschlossenen Tage"],
  ["es", "Aún no hay días completos"],
] as const)("uses the %s All Time empty state", (language, label) => {
  expect(
    getReportPeriodLabel(null, createAppI18n(language).t, true, true),
  ).toBe(label);
});

test("preserves the regional format when a date range exists", () => {
  const range = "Mar 2025 – Feb 2026";
  expect(getReportPeriodLabel(range, createAppI18n("de").t)).toBe(range);
});
