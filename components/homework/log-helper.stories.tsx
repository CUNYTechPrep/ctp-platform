import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { LogHelper, type OnUse } from "@/components/homework/log-helper";
import { sessionKeys } from "@/lib/homework/kept-sessions";
import type { Post } from "@/components/homework/use-interview";

const post = fn<Post>();
const onUse = fn<OnUse>();
const LOG = `You: ${"Add a search box to the list of parts. ".repeat(6)}\n\nAgent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.\nPASSWORD=made-up`;
const TURNS = "Agent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.";
const advice = { moments: [{ turns: TURNS, why: "You kept the change small, so your team could review it in a minute." }], advice: "Say which files it may touch before it starts.", written: false };

const open = (canvas: ReturnType<typeof within>) => userEvent.click(canvas.getByRole("button", { name: "Find good turns with AI" }));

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
    post.mockResolvedValue({ status: 200, data: { advice } });
    onUse.mockReset();
    onUse.mockReturnValue(true);
  },
} satisfies Meta<typeof LogHelper>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing goes anywhere until they've seen what would be sent. */
export const FromLogToEntry: Story = {
  parameters: { about: "Open it, paste any text of a few hundred characters, and send it. Nothing leaves this page, and the suggestion is written already. Add a line like PASSWORD=abc to see it hidden." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    const ready = await canvas.findByLabelText<HTMLTextAreaElement>("This is what goes to Claude");
    await expect(ready).toHaveFocus();
    await expect(ready.value).toContain("PASSWORD=[hidden]");
    await expect(canvas.getByText(/^1 thing that looks like a key/)).toBeVisible();
    await expect(post).not.toHaveBeenCalled();
    await userEvent.type(ready, "\ntoken: made-up-too");
    await userEvent.click(canvas.getByRole("button", { name: "Send it and get suggestions" }));
    await waitFor(() => expect(canvas.getByText(/You kept the change small/)).toBeVisible());
    await expect(canvas.getByRole("group", { name: "Suggestions" })).toHaveFocus();
    await expect(JSON.stringify(post.mock.calls)).not.toContain("made-up");
    await userEvent.click(canvas.getByRole("button", { name: "Ownership" }));
    await expect(onUse).toHaveBeenCalledWith(TURNS, "ownership");
    await expect(canvas.getByText("Added to Ownership.")).toHaveFocus();
  },
};

export const FromAFile: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    const lines = LOG.split("\n\n").map((content) => JSON.stringify({ message: { role: "user", content } }));
    await userEvent.upload(canvas.getByLabelText("Or pick the session's file"), new File([lines.join("\n")], "session.jsonl"));
    await expect(await canvas.findByLabelText("This is what goes to Claude")).toBeVisible();    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(canvas.getByLabelText<HTMLTextAreaElement>("The whole session").value).toContain("No, only touch the search file.");
  },
};

export const TooShort: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.type(canvas.getByLabelText("The whole session"), "Fix it");
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("too little to read");
  },
};

const WHO = "log-helper-example";
const keptHere = () => Object.keys(localStorage).filter((key) => key.startsWith(sessionKeys(WHO)));
const clearKept = () => keptHere().forEach((key) => localStorage.removeItem(key));

/** On the real page: the browser keeps what's in the box, and what they cut goes there too. */
export const KeptInTheBrowser: Story = {
  tags: ["!design-system"],
  args: { keeps: true, userId: WHO },
  beforeEach: () => clearKept,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(`${LOG}\nThe name of a client`);
    await expect(keptHere()).toHaveLength(0);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    const ready = await canvas.findByLabelText<HTMLTextAreaElement>("This is what goes to Claude");
    await expect(canvas.getByText(/This browser keeps what's in this box for 30 days/)).toBeVisible();
    const kept = () => localStorage.getItem(keptHere()[0]!)!;
    await expect(kept()).toContain("The name of a client");
    await expect(kept()).not.toContain("made-up");
    ready.setSelectionRange(ready.value.indexOf("\nThe name"), ready.value.length);
    await userEvent.keyboard("{Delete}");
    await expect(kept()).not.toContain("The name of a client");
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await expect(keptHere()).toHaveLength(1);
    await expect(post).not.toHaveBeenCalled();
  },
};

/** The helper still works, and says that the session isn't on their dashboard. */
export const BrowserIsFull: Story = {
  tags: ["!design-system"],
  args: { keeps: true, userId: WHO },
  beforeEach: () => {
    const full = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("No room", "QuotaExceededError");
    });
    return () => full.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await expect(await canvas.findByText(/Your browser didn't keep a copy/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Send it and get suggestions" }));
    await expect(await canvas.findByText(/You kept the change small/)).toBeVisible();
  },
};

/** An exchange goes in whole or not at all. */
export const NoRoom: Story = {
  parameters: { about: "Open it, paste any text of a few hundred characters, and send it. The entry is full, so a suggestion can't be added." },
  beforeEach: () => {
    post.mockResolvedValue({ status: 200, data: { advice } });
    onUse.mockReturnValue(false);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Agents" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("no room");
    await expect(canvas.getByRole("button", { name: "Agents" })).toBeEnabled();
  },
};

/** What they had ready is still there when it couldn't be read, with what to look for in the meantime. */
export const CantAnswer: Story = {
  parameters: { about: "Open it, paste any text of a few hundred characters, and send it. It can't be read right now, and what you pasted is still there." },
  beforeEach: () => {
    post.mockResolvedValue({ status: 503, data: { message: "The helper can't answer right now. Try again in a minute." } });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("can't answer right now"));
    await expect(canvas.getByLabelText("This is what goes to Claude")).toBeVisible();
    await expect(canvas.getByText("You noticed something wrong before it went out.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    const raw = canvas.getByLabelText("The whole session");
    await expect(raw).toHaveFocus();
    // Still there, so they don't have to paste it again.
    await expect(raw).toHaveValue(LOG);
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** The answer came, and nothing in it could be shown. The log is still there to send again. */
export const NothingUsable: Story = {
  parameters: { about: "Open it, paste any text of a few hundred characters, and send it. Nothing good comes back, and it says what to look for yourself." },
  beforeEach: () => {
    post.mockResolvedValue({ status: 200, data: { advice: { moments: [], advice: "", written: true } } });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("No good suggestions came back"));
    await expect(canvas.getByLabelText<HTMLTextAreaElement>("This is what goes to Claude").value).toContain("only touch the search file");
    await expect(canvas.getByText("You noticed something wrong before it went out.")).toBeVisible();
  },
};

/** They can close it and write on. The button says when the answer is there, and the keyboard stays where they are. */
export const ClosedWhileReading: Story = {
  tags: ["!design-system"],
  render: (args) => (
    <>
      <LogHelper {...args} />
      <input aria-label="Another box" />
    </>
  ),
  play: async ({ canvasElement }) => {
    let answer: (value: Awaited<ReturnType<Post>>) => void = () => {};
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const canvas = within(canvasElement);
    await open(canvas);
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(LOG);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Send it and get suggestions" }));
    await open(canvas);
    await expect(canvas.getByRole("status")).toHaveTextContent("Reading your log…");
    await userEvent.type(canvas.getByLabelText("Another box"), "On I go");
    answer({ status: 200, data: { advice } });
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Your suggestions are ready."));
    await expect(canvas.getByLabelText("Another box")).toHaveFocus();
    await open(canvas);
    await expect(canvas.getByText(/You kept the change small/)).toBeVisible();
  },
};

/** Closed until they ask for it, and closing it doesn't lose what they pasted. */
export const Closed: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Find good turns with AI" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByLabelText("The whole session")).not.toBeVisible();
    await userEvent.click(button);
    await userEvent.type(canvas.getByLabelText("The whole session"), "You: Why?");
    await userEvent.click(button);
    await expect(canvas.getByLabelText("The whole session")).not.toBeVisible();
    await userEvent.click(button);
    await expect(canvas.getByLabelText("The whole session")).toHaveValue("You: Why?");
    await userEvent.click(button);
  },
};

export const Out: Story = {
  parameters: { about: "There's no AI here at all, so it only says what to look for." },
  args: { toClaude: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "What to look for" }));
    await expect(canvas.getByText("You noticed something wrong before it went out.")).toBeVisible();
  },
};
