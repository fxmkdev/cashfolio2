import { MantineProvider } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { expect, inject, test } from "vitest";
import { Temporal as FallbackTemporal } from "temporal-polyfill/implementation";
import { UserLocaleProvider } from "@/user-locale-context";
import type { UserLocale } from "@/user-locale";
import { Temporal } from "./temporal";
import {
  createDateInputValueFromUtcDay,
  formatDateInputValueAsUtcDayIsoString,
  getDateInputValueFormat,
  normalizeDateInputValue,
} from "./date";

declare module "vitest" {
  interface ProvidedContext {
    temporalMode: "native" | "polyfill";
  }
}

test("selects the Temporal implementation specified by the project", () => {
  const native = Reflect.get(globalThis, "Temporal") as
    typeof Temporal | undefined;
  if (inject("temporalMode") === "native") {
    expect(native).toBeDefined();
    expect(Temporal).toBe(native);
  } else {
    expect(Temporal).toBe(FallbackTemporal);
  }
});

test("switching Regional Format updates the open calendar and preserves the booking day", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let submittedDay: string | undefined;
  function render(locale: UserLocale) {
    flushSync(() => {
      root.render(
        <MantineProvider>
          <UserLocaleProvider locale={locale}>
            <DateInput
              defaultValue="2026-03-29"
              valueFormat={getDateInputValueFormat(locale)}
              dateParser={(value) => normalizeDateInputValue(value, locale)}
              popoverProps={{
                withinPortal: false,
                transitionProps: { duration: 0 },
              }}
              onChange={(value) => {
                submittedDay = formatDateInputValueAsUtcDayIsoString(
                  value,
                  locale,
                );
              }}
            />
          </UserLocaleProvider>
        </MantineProvider>,
      );
    });
  }
  const selectedDate = () =>
    host.querySelector("button[data-selected]")?.getAttribute("aria-label");
  try {
    render("en-US");
    const input = host.querySelector("input")!;
    expect(input.value).toBe("03/29/2026");
    input.focus();
    await expect.poll(selectedDate).toBe("March 29, 2026");
    expect(host.querySelector("th")?.textContent).toBe("Sun");

    render("de-CH");
    await expect.poll(() => input.value).toBe("29.03.2026");
    expect(selectedDate()).toBe("29. März 2026");
    expect(host.querySelector("th")?.textContent).toBe("Mo");
    expect(submittedDay).toBeUndefined();
    host
      .querySelector<HTMLButtonElement>('button[aria-label="30. März 2026"]')!
      .click();
    expect(submittedDay).toBe("2026-03-30T00:00:00.000Z");
  } finally {
    flushSync(() => root.unmount());
    host.remove();
  }
});

test.each([
  ["en-US", "03/29/2026"],
  ["de-CH", "29.03.2026"],
  ["fr-FR", "29/03/2026"],
])(
  "DateInput displays and submits the same calendar day in %s",
  (locale, label) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const pickerDate = createDateInputValueFromUtcDay(
      "2026-03-29T00:00:00.000Z",
    );
    try {
      flushSync(() => {
        root.render(
          <MantineProvider>
            <DateInput
              value={pickerDate}
              valueFormat={getDateInputValueFormat(locale)}
            />
          </MantineProvider>,
        );
      });
      expect(host.querySelector("input")?.value).toBe(label);
      expect(formatDateInputValueAsUtcDayIsoString(pickerDate, locale)).toBe(
        "2026-03-29T00:00:00.000Z",
      );
    } finally {
      flushSync(() => root.unmount());
      host.remove();
    }
  },
);
