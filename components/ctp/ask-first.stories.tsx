import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { AskFirst } from "@/components/ctp/ask-first";

const onYes = fn<(note: string) => Promise<boolean>>();

const meta = {
  title: "CTP/AskFirst",
  component: AskFirst,
  args: { name: "Maya Okafor", title: "Take Maya Okafor off the team?", body: <p>They stay in the cohort. The team&apos;s keys keep working.</p>, doIt: "Remove", doing: "Removing...", onYes },
  beforeEach: () => {
    onYes.mockReset();
    onYes.mockResolvedValue(true);
  },
} satisfies Meta<typeof AskFirst>;

export default meta;
type Story = StoryObj<typeof meta>;

const open = async (canvasElement: HTMLElement) => {
  await userEvent.click(within(canvasElement).getByRole("button"));
  const dialog = await within(document.body).findByRole("dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
};
const closed = () => waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());

/** Nothing happens before the second press. */
export const Asks: Story = {
  play: async ({ canvasElement }) => {
    const first = await open(canvasElement);
    await userEvent.click(first.getByRole("button", { name: "Keep" }));
    await closed();
    await expect(onYes).not.toHaveBeenCalled();
    await userEvent.click((await open(canvasElement)).getByRole("button", { name: "Remove" }));
    await expect(onYes).toHaveBeenCalledExactlyOnceWith("");
    await closed();
  },
};

/** The audit log needs a note for this one. */
export const NeedsAWhy: Story = {
  args: { doIt: "Drop", doing: "Dropping...", title: "Drop Maya Okafor from C12?", why: "needed" },
  beforeEach: () => void onYes.mockResolvedValueOnce(false),
  play: async ({ canvasElement }) => {
    const ask = await open(canvasElement);
    const why = ask.getByRole("textbox", { name: "Why?" });
    await expect(why).toBeRequired();
    await expect(why).toHaveAccessibleDescription("A few words are enough. It stays in the audit log and can't be changed. Leave out health and other private details.");
    // A dot says nothing.
    await userEvent.type(why, " .  ");
    await expect(ask.getByRole("button", { name: "Drop" })).toBeDisabled();
    await userEvent.type(why, "Took a job");
    await userEvent.click(ask.getByRole("button", { name: "Drop" }));
    // It didn't work, so what they wrote is still there.
    await waitFor(() => expect(ask.getByRole("button", { name: "Drop" })).toBeEnabled());
    await expect(why).toHaveValue(" .  Took a job");
    await userEvent.click(ask.getByRole("button", { name: "Drop" }));
    await closed();
  },
};

/** Takes nothing away, and a note can help. */
export const QuietWithANote: Story = {
  args: { doIt: "Undo drop", doing: "Undoing...", title: "Bring Maya Okafor back into C12?", keep: "Cancel", quiet: true, why: "optional" },
  play: async ({ canvasElement }) => {
    const ask = await open(canvasElement);
    await expect(ask.getByRole("textbox", { name: "Why? You can leave this empty" })).not.toBeRequired();
    await userEvent.click(ask.getByRole("button", { name: "Undo drop" }));
    await expect(onYes).toHaveBeenCalledExactlyOnceWith("");
  },
};
