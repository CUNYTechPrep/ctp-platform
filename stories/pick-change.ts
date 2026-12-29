import { userEvent, waitFor, within } from "storybook/test";

/** What someone can change in a row, from the menu under its Change button. It closes the menu again. */
export async function changesOf(canvasElement: HTMLElement, name: string) {
  const button = within(canvasElement).queryByRole("button", { name: `Change ${name}` });
  if (!button) return [];
  await userEvent.click(button);
  const texts = within(await within(document.body).findByRole("menu")).getAllByRole("menuitem").map(({ textContent }) => textContent);
  await userEvent.keyboard("{Escape}");
  await waitFor(() => {
    if (within(document.body).queryByRole("menu")) throw new Error("The menu is still open.");
  });
  return texts;
}

/** Opens a window from the Change button of a row. */
export async function pickChange(canvasElement: HTMLElement, name: string, change: string) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: `Change ${name}` }));
  await userEvent.click(await within(document.body).findByRole("menuitem", { name: change }));
  const dialog = await within(document.body).findByRole("dialog");
  // It fades in.
  await waitFor(() => {
    if (getComputedStyle(dialog).opacity !== "1") throw new Error("The window is still fading in.");
  });
  return within(dialog);
}
