import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { LogHelper, type OnUse } from "@/components/homework/log-helper";
import type { Post } from "@/components/homework/use-interview";

const post = fn<Post>();
const onUse = fn<OnUse>();
const LOG = `You: ${"Add a search box to the list of parts. ".repeat(6)}\n\nAgent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.\nPASSWORD=made-up`;
const advice = { moments: [{ quote: "No, only touch the search file.", why: "You kept the change small, so your team could review it in a minute." }], advice: "Say which files it may touch before it starts.", written: false };

const meta = {
  title: "Homework/LogHelper",
  component: LogHelper,
  args: { itemId: "sample", userId: "me", toClaude: true, post, onUse },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    post.mockReset();
    onUse.mockReset();
    onUse.mockReturnValue(true);
  },
} satisfies Meta<typeof LogHelper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing goes anywhere until they've seen what would be sent. */
export const FromLogToEntry: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { advice } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Your log"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    const ready = await canvas.findByLabelText<HTMLTextAreaElement>("This is what goes to Claude");
    await expect(ready.value).toContain("PASSWORD=[hidden]");
    await expect(canvas.getByText(/^1 thing that looks like a key/)).toBeVisible();
    await expect(post).not.toHaveBeenCalled();
    await userEvent.type(ready, "\ntoken: made-up-too");
    await userEvent.click(canvas.getByRole("button", { name: "Send it and get suggestions" }));
    await waitFor(() => expect(canvas.getByText(/You kept the change small/)).toBeVisible());
    await expect(JSON.stringify(post.mock.calls)).not.toContain("made-up");
    await userEvent.click(canvas.getByRole("button", { name: "Ownership" }));
    await expect(onUse).toHaveBeenCalledWith("No, only touch the search file.", "ownership");
    await expect(canvas.getByText("Added to Ownership.")).toBeVisible();
  },
};

export const FromAFile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lines = LOG.split("\n\n").map((content) => JSON.stringify({ message: { role: "user", content } }));
    await userEvent.upload(canvas.getByLabelText("Or pick the session's file"), new File([lines.join("\n")], "session.jsonl"));
    await expect(await canvas.findByLabelText("This is what goes to Claude")).toBeVisible();
  },
};

export const TooShort: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your log"), "Fix it");
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("too little to read");
  },
};

/** A quote goes in whole or not at all. */
export const NoRoom: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { advice } });
    onUse.mockReturnValue(false);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Your log"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Technical" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("no room");
    await expect(canvas.getByRole("button", { name: "Technical" })).toBeEnabled();
  },
};

/** What they had ready is still there when it couldn't be read, with what to look for in the meantime. */
export const CantAnswer: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 503, data: { message: "The helper can't answer right now. Try again in a minute." } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Your log"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("can't answer right now"));
    await expect(canvas.getByLabelText("This is what goes to Claude")).toBeVisible();
    await expect(canvas.getByText("You noticed something wrong before it went out.")).toBeVisible();
  },
};

export const Out: Story = { args: { toClaude: false } };
