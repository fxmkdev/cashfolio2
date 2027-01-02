import { expect, userEvent, waitFor, within } from "storybook/test";

export async function monthlyHistory(canvas: ReturnType<typeof within>) {
  return within(await canvas.findByRole("region", { name: "Monthly History" }));
}

export function visiblePeriods(card: ReturnType<typeof within>) {
  const picker = card.getByRole("combobox", {
    name: "Explore Period",
  }) as HTMLSelectElement;
  return Array.from(picker.options)
    .slice(1)
    .map((o) => o.value);
}

export async function selectGroceries(
  history: ReturnType<typeof within>,
  label = "Metric",
) {
  const selector = history.getByRole("textbox", { name: label });
  await userEvent.click(selector);
  await userEvent.clear(selector);
  await userEvent.type(selector, "Groceries");
  const option = await history.findByRole("option", { name: "Groceries" });
  // A category used only before the report must stay out of the picker.
  await expect(
    history.queryByRole("option", { name: "Old Groceries" }),
  ).toBeNull();
  await userEvent.click(option);
  return selector;
}

export async function enableRolling(canvasElement: HTMLElement) {
  const history = await monthlyHistory(within(canvasElement));
  await userEvent.click(await history.findByRole("button", { name: "Lines" }));
  await userEvent.click(
    await within(canvasElement.ownerDocument.body).findByRole(
      "menuitemcheckbox",
      { name: "Rolling Average" },
    ),
  );
  await userEvent.keyboard("{Escape}");
}

export async function expectActiveRange(
  history: ReturnType<typeof within>,
  name: string,
) {
  await waitFor(() =>
    expect(history.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-current",
      "true",
    ),
  );
}
