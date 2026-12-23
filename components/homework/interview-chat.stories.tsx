import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { InterviewChat } from "@/components/homework/interview-chat";
import { useInterview, type Post } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import type { ChatLine, Interview } from "@/lib/homework/interview-state";

const post = fn<Post>();
const beforeSend = fn<() => Promise<boolean>>();
const onReply = fn<(reply: ChatLine) => void>();

const fresh: Interview = { lines: [], out: null, common: null, stuck: "empty", done: "empty", closed: false };
const common = [
  { question: "What if nobody is coming?", answer: "Then the printer has nothing to do. Give it `null`." },
  { question: "Do spaces take up room?", answer: 'They do. "Mary Ann" is eight.' },
];
const lines: ChatLine[] = [
  { position: 1, kind: "MESSAGE", text: "What if nobody is coming?", tier: null },
  { position: 2, kind: "ANSWER", text: "Then the printer has nothing to do. Give it `null`.", tier: null },
  { position: 3, kind: "MESSAGE", text: "OK. I'd keep the longest name so far and look at each one.", tier: null },
  { position: 4, kind: "QUESTION", text: "What are you holding before you've looked at anyone?", tier: null },
  { position: 5, kind: "STUCK", text: "I'm stuck.", tier: null },
  { position: 6, kind: "HINT", text: "You're holding one name in your hand and one on the table. What do you need to know about the two of them before you swap?", tier: 2 },
];

type ChatProps = { first: Interview; changed: boolean; withMicrophone: boolean };

function Chat({ first, changed, withMicrophone }: ChatProps) {
  const talk = useInterview({ itemId: "sample", userId: "me", first, post, beforeSend, onReply });
  // Stands in for a microphone: it fills the box, and the fellow presses Send.
  const beside = withMicrophone
    ? ({ setText, disabled }: { setText: (text: string) => void; disabled: boolean }) => (
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setText("I said this out loud")}>
          Speak
        </Button>
      )
    : undefined;
  return <InterviewChat talk={talk} changed={changed} beside={beside} />;
}

const meta = {
  title: "Homework/InterviewChat",
  component: Chat,
  args: { first: fresh, changed: false, withMicrophone: false },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    post.mockReset();
    onReply.mockReset();
    beforeSend.mockReset();
    beforeSend.mockResolvedValue(true);
  },
} satisfies Meta<typeof Chat>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Asking: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, lines: lines.slice(0, 2) } } });
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "I'm stuck" })).toBeDisabled();
    const box = canvas.getByLabelText("Your message");
    await userEvent.type(box, "What if nobody{Shift>}{Enter}{/Shift}is coming?{Enter}");
    await waitFor(() => expect(within(canvas.getByRole("log")).getByText(/nothing to do/)).toBeVisible());
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/chat", { action: "message", text: "What if nobody\nis coming?", openedBy: "me", toClaude: true });
    await expect(box).toHaveValue("");
    // Where a voice would read the reply out loud.
    await expect(onReply).toHaveBeenCalledWith(lines[1]);
  },
};

/** What they type while it answers is still there after. */
export const TypingOn: Story = {
  play: async ({ canvasElement }) => {
    let answer: (value: { status: number; data: unknown }) => void = () => {};
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const box = within(canvasElement).getByLabelText("Your message");
    await userEvent.type(box, "First.{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    await userEvent.type(box, " Second.");
    answer({ status: 200, data: { interview: { ...fresh, lines: lines.slice(0, 2) } } });
    await waitFor(() => expect(box).toHaveValue("Second."));
  },
};

export const Going: Story = { args: { first: { ...fresh, lines, stuck: "locked", done: null } } };

/** What they typed stays in the box when it couldn't be sent. */
export const CantAnswer: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 503, data: { interview: { ...fresh, common }, message: "The interviewer can't answer right now." } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "Hello?{Enter}");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("can't answer right now"));
    await expect(canvas.getByLabelText("Your message")).toHaveValue("Hello?");
    await expect(canvas.getByText("Do spaces take up room?")).toBeVisible();
  },
};

/** The limit was reached in another tab. The box goes, and what they typed is still there to copy. */
export const LimitWhileTyping: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 409, data: { interview: { ...fresh, out: "day-limit", common }, message: "Your message wasn't sent." } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "One more thing{Enter}");
    await waitFor(() => expect(canvas.queryByLabelText("Your message")).toBeNull());
    await expect(canvas.getByText("One more thing")).toBeVisible();
  },
};

/** The due date passed, and the page read the server again while the chat was open. */
export const ClosesWhileOpen: Story = {
  render: (args) => {
    const [closed, setClosed] = useState(false);
    return (
      <div className="grid gap-3">
        <Button type="button" variant="outline" onClick={() => setClosed(true)}>
          Read the page again
        </Button>
        <Chat {...args} first={{ ...args.first, closed }} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "Half a thought");
    await userEvent.click(canvas.getByRole("button", { name: "Read the page again" }));
    await expect(canvas.getByText("This is turned in, so the chat is closed.")).toBeVisible();
    await expect(canvas.getByText("Half a thought")).toBeVisible();
  },
};

export const NotSavedYet: Story = {
  play: async ({ canvasElement }) => {
    beforeSend.mockResolvedValue(false);
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "Hello?{Enter}");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("isn't saved yet"));
    await expect(post).not.toHaveBeenCalled();
  },
};

/** With no Haiku, the buttons give what an instructor wrote. */
export const Out: Story = {
  args: { first: { ...fresh, out: "off", common, stuck: null, done: null } },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, out: "off", common, stuck: "locked", done: null, lines: lines.slice(4) } } });
    const canvas = within(canvasElement);
    await expect(canvas.queryByLabelText("Your message")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "I'm stuck" }));
    await waitFor(() => expect(canvas.getByText(/Hint 2 of 4/)).toBeVisible());
    await expect(canvas.getByRole("button", { name: "I'm stuck" })).toBeDisabled();
    // This page never said that anything goes to Claude, so nothing does.
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/chat", { action: "stuck", openedBy: "me", toClaude: false });
  },
};

export const LimitReached: Story = { args: { first: { ...fresh, lines, out: "problem-limit", common, stuck: "done", done: "finished" } } };
export const Closed: Story = { args: { first: { ...fresh, lines, closed: true, stuck: "closed" } } };

/** What they wrote isn't kept, and the way to get help stays on the page. */
export const GettingHelp: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: fresh, help: "You can call or text 988 at any hour to talk with someone." } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "It's all too much{Enter}");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("988"));
    await expect(onReply).not.toHaveBeenCalled();
  },
};

export const WithSomethingBeside: Story = {
  args: { withMicrophone: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Speak" }));
    await expect(canvas.getByLabelText("Your message")).toHaveValue("I said this out loud");
    await expect(post).not.toHaveBeenCalled();
  },
};
