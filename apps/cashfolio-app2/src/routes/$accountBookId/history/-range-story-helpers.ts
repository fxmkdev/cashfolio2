import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";

export function rangeControls(element: HTMLElement) {
  const canvas = within(element);
  const button = (name: string) => canvas.getByRole("button", { name });
  const slider = (name: string) =>
    canvas.getByRole("slider", { name }) as HTMLInputElement;
  const click = (name: string) => userEvent.click(button(name));

  async function check(
    preset: string | null,
    start: string,
    end: string,
    loading = false,
  ) {
    return waitFor(
      async () => {
        await click("Read Chart State");
        const input = canvas.getByRole("textbox", {
          name: "Chart State",
        }) as HTMLInputElement;
        const { rangeX, ratioX, rangeY, legend, averages } = JSON.parse(
          input.value,
        );
        const active = element.querySelectorAll(
          ".ag-charts-range-buttons--buttons .ag-charts-toolbar__button--active",
        );
        expect(Array.from(active, (b) => b.textContent?.trim())).toEqual(
          preset ? [preset] : [],
        );
        expect(rangeX.start.value).toBe(new Date(start).toISOString());
        expect(rangeX.end.value).toBe(new Date(end).toISOString());
        if (loading) {
          expect(button("All")).toHaveAttribute("aria-disabled", "true");
          expect(canvas.queryByRole("slider", { name: "Minimum" })).toBeNull();
          expect(canvas.queryByRole("slider", { name: "Maximum" })).toBeNull();
        } else {
          expect(button("All")).toHaveAttribute("aria-disabled", "false");
          // AG Charts rounds each handle's accessible position to a whole percent.
          expect(slider("Minimum").valueAsNumber).toBe(
            Math.round(ratioX.start * 100),
          );
          expect(slider("Maximum").valueAsNumber).toBe(
            Math.round(ratioX.end * 100),
          );
        }
        return { rangeY, legend, averages };
      },
      { timeout: 3000 },
    );
  }

  return {
    click,
    check,
    positions: () => [
      slider("Minimum").valueAsNumber,
      slider("Maximum").valueAsNumber,
    ],
    move: (name: "Minimum" | "Maximum", value: number) =>
      fireEvent.change(slider(name), { target: { value: String(value) } }),
  };
}

export async function checkBackfillState(
  canvasElement: HTMLElement,
  toggleLegend: boolean,
) {
  const { click, check, move } = rangeControls(canvasElement);
  const start = toggleLegend ? "2025-12-01" : "2025-12-31";
  const end = toggleLegend ? "2026-12-01" : "2026-12-31";
  await check(null, start, end, true);
  if (toggleLegend)
    await userEvent.click(
      within(canvasElement).getByRole("switch", {
        name: /^Cumulative Income, Legend item/,
      }),
    );
  const initial = await check(null, start, end, true);
  if (toggleLegend)
    expect(initial.legend).toContainEqual(
      expect.objectContaining({ itemId: "cumulativeMetric", visible: true }),
    );
  await click("Prepend Older Points");
  expect(await check(null, start, end, true)).toEqual(initial);
  await click("Complete History");
  expect(await check("1Y", start, end)).toEqual(initial);

  await click("6M");
  await check("6M", toggleLegend ? "2026-06-01" : "2026-06-30", end);
  await move("Minimum", 25);
  await check(null, toggleLegend ? "2024-01-01" : "2023-12-31T06:00:00Z", end);
}
