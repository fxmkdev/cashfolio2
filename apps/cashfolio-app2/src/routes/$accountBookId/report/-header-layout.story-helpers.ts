import { expect, userEvent, waitFor, within } from "storybook/test";

export async function checkReverseTab(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const toolbar = canvas
    .getByTestId("period-picker-trigger")
    .closest("header")!;
  const group = (name: string) =>
    within(canvas.getByRole("radiogroup", { name }));
  const expenses = group("Breakdown Type").getByRole("radio", {
    name: "Expenses",
  });
  const bar = group("Breakdown Chart Type").getByRole("radio", {
    name: "Bar",
  }) as HTMLInputElement;
  const label = bar.labels![0];
  expenses.focus();
  window.scrollBy(0, label.getBoundingClientRect().top - 5);
  await userEvent.tab({ shift: true });
  await expect(bar).toHaveFocus();
  await waitFor(() => {
    expect(label.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      toolbar.getBoundingClientRect().bottom,
    );
  });
}

function expectReachable(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
  const hit = document.elementFromPoint(
    rect.left + rect.width / 2,
    rect.top + rect.height / 2,
  );
  expect(element.contains(hit)).toBe(true);
}

export async function checkLandscapeOptions(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  canvas.getByTestId("flow-of-funds").scrollIntoView();
  await userEvent.click(canvas.getByRole("button", { name: "Ansicht" }));
  const panel = await canvas.findByRole("dialog", { name: "Ansicht" });
  const compare = within(panel).getByRole("combobox", {
    name: "Vergleichen mit",
  });
  await waitFor(() =>
    expect(panel.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    ),
  );
  panel.scrollTop = panel.scrollHeight;
  await waitFor(() => expectReachable(compare));
  await userEvent.click(compare);
  const off = await within(panel).findByRole("option", {
    name: "Kein Vergleich",
  });
  await waitFor(() => expectReachable(off));
  await userEvent.pointer([{ keys: "[TouchA]", target: off }]);
  await expect(compare).toHaveValue("Kein Vergleich");
  compare.focus();
  await userEvent.keyboard("{Enter}");
  const previous = await within(panel).findByRole("option", {
    name: "Vorheriger Zeitraum",
  });
  await waitFor(() => expectReachable(previous));
  await userEvent.keyboard("{ArrowUp}{Enter}");
  await expect(compare).toHaveValue("Vorheriger Zeitraum");
}
