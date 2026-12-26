import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { InterviewChat } from "@/components/homework/interview-chat";
import { useInterview, type Post } from "@/components/homework/use-interview";
import { ProblemText } from "@/components/homework/problem-text";
import { Button } from "@/components/ui/button";
import type { ChatLine, Interview } from "@/lib/homework/interview-state";
import { chatKey } from "@/lib/homework/kept-chat";

const post = fn<Post>();
const beforeSend = fn<() => Promise<boolean>>();
const onReply = fn<(reply: ChatLine) => void>();

const fresh: Interview = { hints: [], sent: 0, out: null, common: null, stuck: "empty", done: "empty", next: "question", closed: false };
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
const finished: ChatLine[] = [
  ...lines,
  { position: 7, kind: "DONE", text: "I'm done.", tier: null },
  { position: 8, kind: "CLOSING", text: "What does your code hold on to while it goes through the list?", tier: null },
  { position: 9, kind: "MESSAGE", text: "Only one name, so it stays small however long the list is.", tier: null },
  { position: 10, kind: "CLOSING", text: "What would make it give back the wrong name?", tier: null },
];
const feedback: ChatLine[] = [
  { position: 11, kind: "DONE", text: "How did I do?", tier: null },
  {
    position: 12,
    kind: "FEEDBACK",
    text: [
      "Your work\n4 of 5 tests pass.\nKeep: “for name in names:”\nYou look at each name once, so a longer guest list only takes a little longer.\nLook again at: “longest = names[0]”\nThis takes the first name before you know there is one. What does it do with an empty list?",
      "How you talked it through\nKeep: “Only one name, so it stays small”\nYou give the reason right after the claim. That lets the other person check it with you.\nNext time: “I'd keep the longest name so far”\nThat's a clear plan. Try it out loud on three names before you build, so you both see the odd cases early.",
    ].join("\n\n"),
    tier: null,
  },
];
const PROBLEM = "A party app prints name tags, and the printer needs to know how much room to leave.\n\nReturn the longest name:\n\n- If two are the same length, return the first.\n- If nobody is coming, return `null`.\n\nThe loop is already there.";
/** What this browser kept from before. */
const keep = (chat: ChatLine[]) => () => localStorage.setItem(chatKey("me", "sample"), JSON.stringify(chat));

type ChatProps = { itemId: string; first: Interview; changed: boolean; withMicrophone: boolean };

function Chat({ itemId, first, changed, withMicrophone }: ChatProps) {
  const talk = useInterview({ itemId, userId: "me", first, post, beforeSend, tests: () => ({ passed: 4, total: 5 }), onReply });
  // Stands in for a microphone: it fills the box, and the fellow presses Send.
  const beside = withMicrophone
    ? ({ setText, disabled }: { setText: (text: string) => void; disabled: boolean }) => (
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setText("I said this out loud")}>
          Speak
        </Button>
      )
    : undefined;
  return <InterviewChat title="The longest name" opening={<ProblemText>{PROBLEM}</ProblemText>} talk={talk} changed={changed} beside={beside} />;
}

const meta = {
  title: "Homework/InterviewChat",
  component: Chat,
  args: { itemId: "sample", first: fresh, changed: false, withMicrophone: false },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    localStorage.removeItem(chatKey("me", "sample"));
    post.mockReset();
    onReply.mockReset();
    beforeSend.mockReset();
    beforeSend.mockResolvedValue(true);
  },
} satisfies Meta<typeof Chat>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The interviewer starts with the problem, and it stays one press away. */
export const StartsWithTheProblem: Story = {
  beforeEach: keep(finished),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const log = canvas.getByRole("log", { name: "Chat with the interviewer" });
    await expect(log.querySelector("li")).toHaveTextContent(/^InterviewerA party app prints name tags/);
    await waitFor(() => expect(log.scrollTop).toBeGreaterThan(0));
    await userEvent.click(canvas.getByRole("button", { name: "Back to the problem" }));
    await waitFor(() => expect(log.scrollTop).toBe(0));
    await expect(log).toHaveFocus();
  },
};

/** A reply doesn't take them away from what they went up to read, and what they send themselves is shown. */
export const ReadingWhileItAnswers: Story = {
  beforeEach: keep(finished),
  play: async ({ canvasElement }) => {
    const answers: ((value: { status: number; data: unknown }) => void)[] = [];
    post.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const canvas = within(canvasElement);
    const log = canvas.getByRole("log");
    const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 2;
    await userEvent.type(canvas.getByLabelText("Your message"), "And then?{Enter}");
    await waitFor(() => expect(answers).toHaveLength(1));
    await waitFor(() => expect(atEnd()).toBe(true));
    await userEvent.click(canvas.getByRole("button", { name: "Back to the problem" }));
    await waitFor(() => expect(log.scrollTop).toBe(0));
    // The browser says that it scrolled a moment after it did.
    await new Promise((resolve) => setTimeout(resolve, 100));
    answers[0]!({ status: 200, data: { interview: { ...fresh, sent: 4 }, said: [{ position: 11, kind: "MESSAGE", text: "And then?", tier: null }, { position: 12, kind: "ANSWER", text: "Then you build it.", tier: null }] } });
    await expect(await canvas.findByText("Then you build it.")).toBeInTheDocument();
    await expect(log.scrollTop).toBe(0);
    await userEvent.type(canvas.getByLabelText("Your message"), "OK{Enter}");
    await waitFor(() => expect(answers).toHaveLength(2));
    await waitFor(() => expect(atEnd()).toBe(true));
  },
};

/** When the first message can't be sent there's no chat yet, so it's back at the problem. */
export const FirstMessageFails: Story = {
  render: (args) => (
    // Small enough that the problem alone has to scroll.
    <div className="[&_[role=log]]:max-h-24">
      <Chat {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 503, data: { interview: fresh, message: "The interviewer can't answer right now." } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "Hello?{Enter}");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("can't answer right now"));
    await waitFor(() => expect(canvas.getByRole("log").scrollTop).toBe(0));
    // Where their words go is said before they send any.
    const [note, send] = [canvas.getByText(/go to Claude the way you wrote them/), canvas.getByRole("button", { name: "Send" })];
    await expect(note.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/** Before anyone has said anything there's nowhere to go back from. */
export const BeforeTheFirstMessage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/A party app prints name tags/)).toBeVisible();
    await expect(canvas.getByRole("log").scrollTop).toBe(0);
    await expect(canvas.queryByRole("button", { name: "Back to the problem" })).toBeNull();
  },
};

export const Asking: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, sent: 1 }, said: lines.slice(0, 2) } });
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "I'm stuck" })).toBeDisabled();
    // Nothing to download yet.
    await expect(canvas.queryByRole("button", { name: "Download this chat" })).toBeNull();
    const box = canvas.getByLabelText("Your message");
    await userEvent.type(box, "What if nobody{Shift>}{Enter}{/Shift}is coming?{Enter}");
    await waitFor(() => expect(within(canvas.getByRole("log")).getByText(/nothing to do/)).toBeVisible());
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/chat", { action: "message", text: "What if nobody\nis coming?", openedBy: "me", toClaude: true, kept: [] });
    await expect(box).toHaveValue("");
    // Where a voice would read the reply out loud.
    await expect(onReply).toHaveBeenCalledWith(lines[1]);
    // The next one takes along what was said, because only this browser has it.
    await userEvent.type(box, "And spaces?{Enter}");
    await waitFor(() => expect(post).toHaveBeenLastCalledWith("/api/homework/items/sample/chat", expect.objectContaining({ kept: lines.slice(0, 2).map(({ position, text }) => ({ position, text })) })));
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
    answer({ status: 200, data: { interview: { ...fresh, sent: 1 }, said: lines.slice(0, 2) } });
    await waitFor(() => expect(box).toHaveValue("Second."));
  },
};

export const Going: Story = { args: { first: { ...fresh, sent: 2, hints: lines.slice(4), stuck: "locked", done: null } }, beforeEach: keep(lines) };

/** Someone else used this browser before. */
export const NotTheirs: Story = {
  beforeEach: () => {
    const other = chatKey("someone-else", "sample");
    localStorage.setItem(other, JSON.stringify(lines));
    return () => localStorage.removeItem(other);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/only in this browser/)).toBeVisible();
    await expect(canvas.queryByText("What if nobody is coming?")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Clear this chat" })).toBeNull();
  },
};

/** They wrote on another computer. The hints are there, and what was said isn't. */
export const AnotherBrowser: Story = {
  args: { first: { ...fresh, sent: 2, hints: lines.slice(4), stuck: "locked", done: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("2 messages you sent aren't in this browser.")).toBeVisible();
    await expect(canvas.getByText(/Hint 2 of 4/)).toBeVisible();
  },
};

export const Clearing: Story = {
  args: Going.args,
  beforeEach: keep(lines),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Clear this chat" }));
    await userEvent.click(await page.findByRole("button", { name: "Clear it" }));
    await waitFor(() => expect(canvas.queryByText("What if nobody is coming?")).toBeNull());
    await expect(localStorage.getItem(chatKey("me", "sample"))).toBeNull();
    // The platform has the hints, so they stay.
    await expect(canvas.getByText(/Hint 2 of 4/)).toBeVisible();
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
  },
};

/** They clear the chat in another tab while this one waits for a reply. It stays cleared. */
export const ClearedMeanwhile: Story = {
  args: { first: { ...fresh, sent: 1 } },
  beforeEach: keep(lines.slice(0, 2)),
  play: async ({ canvasElement }) => {
    let answer: (value: { status: number; data: unknown }) => void = () => {};
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "And spaces?{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    localStorage.removeItem(chatKey("me", "sample"));
    window.dispatchEvent(new StorageEvent("storage", { key: chatKey("me", "sample"), newValue: null }));
    await waitFor(() => expect(canvas.queryByText("What if nobody is coming?")).toBeNull());
    answer({ status: 200, data: { interview: { ...fresh, sent: 2 }, said: lines.slice(2, 4) } });
    await waitFor(() => expect(canvas.getByText("2 messages you sent aren't in this browser.")).toBeVisible());
    await expect(localStorage.getItem(chatKey("me", "sample"))).toBeNull();
  },
};

/** The browser has no room, or keeps nothing. The chat goes on until the page closes. */
export const NothingKept: Story = {
  tags: ["!design-system"],
  // Its own chat, because the page holds on to it until it closes.
  args: { itemId: "no-room" },
  beforeEach: () => {
    const full = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    return () => full.mockRestore();
  },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, sent: 1 }, said: lines.slice(0, 2) } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "What if nobody is coming?{Enter}");
    await waitFor(() => expect(canvas.getByText(/didn't keep this chat/)).toBeVisible());
    await expect(within(canvas.getByRole("log")).getByText(/nothing to do/)).toBeVisible();
  },
};

/** The file is made in the browser, from the lines on the page. */
export const Downloading: Story = {
  args: { first: { ...fresh, sent: 2, closed: true, stuck: "closed" } },
  beforeEach: keep(lines),
  play: async ({ canvasElement }) => {
    const made = spyOn(URL, "createObjectURL");
    const clicked = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Download this chat" }));
    const link = clicked.mock.contexts[0] as HTMLAnchorElement;
    await expect(link.download).toMatch(/^interview-the-longest-name-\d{4}-\d\d-\d\d\.txt$/);
    const text = await (made.mock.calls[0]![0] as Blob).text();
    for (const line of lines) await expect(text).toContain(line.text);
    await expect(post).not.toHaveBeenCalled();
  },
};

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
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, out: "off", common, stuck: "locked", done: null, hints: lines.slice(4) }, said: lines.slice(4) } });
    const canvas = within(canvasElement);
    await expect(canvas.queryByLabelText("Your message")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "I'm stuck" }));
    await waitFor(() => expect(canvas.getByText(/Hint 2 of 4/)).toBeVisible());
    await expect(canvas.getByRole("button", { name: "I'm stuck" })).toBeDisabled();
    // This page never said that anything goes to Claude, so nothing does.
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/chat", { action: "stuck", openedBy: "me", toClaude: false, kept: [] });
  },
};

/** After both closing questions, the button gives feedback. It says that it isn't a grade. */
export const GettingFeedback: Story = {
  args: { first: { ...fresh, sent: 3, stuck: "locked", done: null, next: "feedback" } },
  beforeEach: keep(finished),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: { ...fresh, sent: 3, stuck: "locked", done: null, next: "feedback" }, said: feedback } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Get my feedback" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "How you talked it through" })).toBeVisible());
    await expect(within(canvas.getByRole("log")).getByText(/has any bearing on the FE ladder/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Get feedback again" })).toBeEnabled();
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/chat", expect.objectContaining({ action: "done", next: "feedback", tests: { passed: 4, total: 5 } }));
  },
};

export const LimitReached: Story = { args: { first: { ...fresh, sent: 2, out: "problem-limit", common, stuck: "done", done: "finished", next: "feedback" } }, beforeEach: keep(lines) };
export const Closed: Story = { args: { first: { ...fresh, sent: 2, closed: true, stuck: "closed" } }, beforeEach: keep(lines) };

/** What they wrote isn't kept, and the way to get help stays on the page. */
export const GettingHelp: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { interview: fresh, help: "You can call or text 988 at any hour to talk with someone." } });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "It's all too much{Enter}");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("988"));
    await expect(onReply).not.toHaveBeenCalled();
    // Not in this browser either.
    await expect(localStorage.getItem(chatKey("me", "sample"))).toBeNull();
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
