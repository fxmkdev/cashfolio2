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
        const { rangeX, ratioX, rangeY, legend } = JSON.parse(input.value);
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
        return { rangeY, legend };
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
