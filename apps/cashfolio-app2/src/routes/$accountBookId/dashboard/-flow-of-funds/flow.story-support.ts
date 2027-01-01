import { expect, userEvent, within, waitFor } from "storybook/test";

export async function clickFlow(
  element: HTMLElement,
  label: string,
  fraction: number | "firstNode" | "lastNode",
  offsetY = 0,
  clicks: 1 | 2 = 1,
) {
  const ribbon = await hoverFlow(element, label, fraction, offsetY);
  await userEvent.pointer({ ...ribbon, keys: "[MouseLeft]".repeat(clicks) });
}

export async function hoverFlow(
  element: HTMLElement,
  label: string,
  fraction: number | "firstNode" | "lastNode",
  offsetY = 0,
) {
  return waitFor(async () => {
    const target = element.querySelector<HTMLElement>(
      ".ag-charts-series-area",
    )!;
    const box = target.getBoundingClientRect();
    const coords = {
      clientX:
        fraction === "firstNode"
          ? box.left + 7
          : fraction === "lastNode"
            ? box.right - 7
            : box.left + box.width * fraction,
      clientY: box.top + box.height * 0.5 + offsetY,
    };
    await userEvent.pointer({ target, coords });
    expect(element.querySelector(".ag-charts-tooltip")).toHaveTextContent(
      label,
    );
    return { target, coords };
  });
}

export async function chooseFlow(
  canvasElement: HTMLElement,
  name: RegExp,
  keyboard = false,
) {
  const card = within(
    await within(canvasElement).findByTestId("flow-of-funds"),
  );
  await userEvent.click(card.getByRole("button", { name: "Explore Flows" }));
  const menu = within(canvasElement.ownerDocument.body);
  const item = await menu.findByRole("menuitem", { name });
  if (keyboard) {
    item.focus();
    await userEvent.keyboard("{Enter}");
  } else await userEvent.click(item);
  await waitFor(() =>
    expect(menu.queryByRole("menuitem", { name })).toBeNull(),
  );
}

export async function selectGrouping(canvasElement: HTMLElement, name: string) {
  await userEvent.click(
    within(canvasElement).getByRole("combobox", { name: "Group Accounts By" }),
  );
  await userEvent.click(
    await within(canvasElement.ownerDocument.body).findByRole("option", {
      name,
    }),
  );
}
