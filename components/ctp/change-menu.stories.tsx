import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { AskFirst } from "@/components/ctp/ask-first";
import { ChangeMenu } from "@/components/ctp/change-menu";

const drop = fn(async () => true);
const meta = {
  title: "CTP/ChangeMenu",
  component: ChangeMenu,
  args: {
    name: "Maya Okafor",
    items: [
      { text: "Bring back", window: <AskFirst name="Maya Okafor" title="Bring Maya Okafor back?" body={<p>They get back what they had.</p>} doIt="Bring back" doing="Bringing back..." quiet onYes={async () => true} /> },
      { text: "Drop", risky: true, window: <AskFirst name="Maya Okafor" title="Drop Maya Okafor?" body={<p>You can undo this.</p>} doIt="Drop" doing="Dropping..." onYes={drop} /> },
    ],
  },
} satisfies Meta<typeof ChangeMenu>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Change Maya Okafor" });
    const body = within(document.body);
    // With the keyboard alone: open the menu, go to the last one, and open its window.
    button.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(body.getByRole("menuitem", { name: "Bring back" })).toHaveFocus());
    await userEvent.keyboard("{End}{Enter}");
    const asks = await body.findByRole("dialog", { name: "Drop Maya Okafor?" });
    await waitFor(() => expect(asks).toContainElement(document.activeElement as HTMLElement));
    await expect(within(asks).getByText("You can undo this.")).toBeInTheDocument();
    await expect(drop).not.toHaveBeenCalled();
    // Out of the window and back on the button.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
    // Out of the menu alone, too.
    await userEvent.keyboard("{Enter}");
    await body.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await expect(button).toHaveFocus();
    // The page works again after both.
    await waitFor(() => expect(getComputedStyle(document.body).pointerEvents).not.toBe("none"));
  },
};

/** Nothing to change, so there's no button. */
export const NothingToChange: Story = {
  args: { items: [false, null] },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};
