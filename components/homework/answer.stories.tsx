import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { touchFirst } from "@/lib/stories/touch-first";
import { chatKey } from "@/lib/homework/kept-chat";
import { Answer, type AnswerProps } from "@/components/homework/answer";
import { Bar } from "@/components/ctp/top-bar";
import { TurnInButton, TurnInFrame, TurnInWords, type TurnInView } from "@/components/homework/turn-in";
import type { Send } from "@/lib/homework/draft-saver";
import { MAX_TURNS_CHARS, NO_CLAIMS, type Claim, type Claims } from "@/lib/homework/entry";
import type { Runner } from "@/lib/runner/client";
import type { RunEvent } from "@/lib/runner/protocol";
import type { EntryWorkFor } from "@/lib/homework/entry-work";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "@/lib/runner/sample";

const send = fn<Send>();
const post = fn<NonNullable<AnswerProps["post"]>>();
const makeRunner = (): Runner => ({ warm: () => {}, dispose: () => {}, run: () => ({ ended: new Promise<never>(() => {}), stop: () => {} }) });

/** The answer with the bar that turns it in, and what goes under the title. A TA or an instructor who looks has neither. */
const OnPage = (args: AnswerProps) =>
  args.mode === "look" ? (
    <Answer {...args} />
  ) : (
    <TurnInFrame view={args.turnIn}>
      <Bar inside="flex justify-end py-2.5">
        <TurnInButton />
      </Bar>
      <div className="mb-6">
        <TurnInWords />
      </div>
      <Answer {...args} />
    </TurnInFrame>
  );

const meta = {
  title: "Homework/Answer",
  component: Answer,
  render: OnPage,
  args: {
    title: "The longest name",
    itemId: "sample",
    versionId: "sample-1",
    userId: "me",
    updatedAt: null,
    mode: "work",
    code: null,
    drawing: null,
    body: "",
    maxLength: 50_000,
    entry: null,
    interview: null,
    hints: { hints: [], block: "empty" },
    toClaude: false,
    turnIn: { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: false, tick: false, excuse: null },
    send,
    post,
    makeRunner,
  },
  decorators: [
    (Story) => (
      <div className="max-w-3xl">
        <Story />
      </div>
    ),
  ],
  beforeEach: () => {
    send.mockReset();
    post.mockReset();
    send.mockResolvedValue({ updatedAt: "2027-02-01T12:00:00.000Z" });
  },
} satisfies Meta<typeof Answer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Writing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "The desk gets a note.");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Saved"), { timeout: 4000 });
    await expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ body: "The desk gets a note.", expectedUpdatedAt: null }));
    // The first save turns "Not started" into "Started" at the top of the page.
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalledTimes(1));
  },
};

let hydrated: Root | undefined;

/** The page is on the screen before its scripts run, and nothing could save what's typed then. */
export const BeforeItCanSave: Story = {
  render: () => <div data-testid="from-server" />,
  // Not at the end of play, because the accessibility check comes after it and needs the page.
  beforeEach: () => () => {
    hydrated?.unmount();
    hydrated = undefined;
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const page = canvas.getByTestId("from-server");
    page.innerHTML = renderToString(<Answer {...args} />);
    await expect(canvas.getByLabelText("Your answer").closest("[inert]")).not.toBeNull();
    await expect(canvas.getByTestId("save-note")).toHaveTextContent("You can start once this has loaded.");
    // A screen reader can't read anything in an inert part of the page.
    await expect(canvas.getByTestId("save-note").closest("[inert]")).toBeNull();
    hydrated = hydrateRoot(page, <Answer {...args} />);
    await waitFor(() => expect(canvas.getByLabelText("Your answer").closest("[inert]")).toBeNull());
    await userEvent.type(canvas.getByLabelText("Your answer"), "Now it counts.");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Saved"), { timeout: 4000 });
    await expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ body: "Now it counts." }));
  },
};

export const Code: Story = {
  args: { code: { drafts: SAMPLE_STARTER, tests: SAMPLE_TESTS, language: "typescript", testsFolded: false } },
};

/** They changed sections, for example, or the problem was taken down. */
export const NotOpenAnymore: Story = {
  args: { body: "My answer" },
  play: async ({ canvasElement }) => {
    send.mockResolvedValue({ status: 404, message: "There's no homework here." });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "!");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("isn't open to you anymore"), { timeout: 4000 });
    await expect(canvas.getByLabelText("Your answer")).toHaveValue("My answer!");
  },
};

/** The server says why, and the next change tries again. */
export const Refused: Story = {
  args: { body: "My answer" },
  play: async ({ canvasElement }) => {
    const message = "This exercise can't be answered that way. Copy your work and reload the page.";
    send.mockResolvedValue({ status: 422, message });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "!");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent(message), { timeout: 4000 });
    send.mockResolvedValue({ updatedAt: "2027-02-01T12:00:00.000Z" });
    await userEvent.type(canvas.getByLabelText("Your answer"), "?");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Saved"), { timeout: 4000 });
  },
};

/** Another tab saved something newer. */
export const Behind: Story = {
  args: { body: "An older answer" },
  play: async ({ canvasElement }) => {
    send.mockResolvedValue({ status: 409 });
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), "!");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("somewhere else"), { timeout: 4000 });
    await expect(canvas.getByRole("button", { name: "Reload" })).toBeVisible();
    await expect(canvas.getByLabelText("Your answer")).toHaveValue("An older answer!");
  },
};

/** Nothing gets through and the browser won't keep it, so a link in the app asks before it takes them away. */
export const LeavingUnsaved: Story = {
  render: (args) => (
    <div className="grid gap-4">
      <a href="/homework" className="text-link underline" onClick={(event) => (event.preventDefault(), routerMock.push("/homework"))}>
        All homework
      </a>
      <Answer {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const full = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    const canvas = within(canvasElement);
    const away = canvas.getByRole("link", { name: "All homework" });
    send.mockResolvedValue(null);
    await userEvent.type(canvas.getByLabelText("Your answer"), "The desk gets a note.");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Can't save right now"), { timeout: 4000 });
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(1);
    await expect(routerMock.push).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    await userEvent.click(away);
    await expect(routerMock.push).toHaveBeenCalledTimes(1);
    // Once it's saved, nobody is asked.
    send.mockResolvedValue({ updatedAt: "2027-02-01T12:00:00.000Z" });
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Saved"), { timeout: 8000 });
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(2);
    ask.mockRestore();
    full.mockRestore();
  },
};

/** They turn it in late with the page open. From then on nothing takes typing, in either language. */
export const ClosingWhileOpen: Story = {
  args: { ...Code.args, updatedAt: "2027-02-01T12:00:00.000Z", hints: { hints: [], block: null } },
  render: function Closing(args) {
    const [mode, setMode] = useState(args.mode);
    return (
      <div className="grid gap-4">
        <button type="button" onClick={() => setMode("closed")}>
          Close it
        </button>
        <OnPage {...args} mode={mode} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = () => canvas.getByRole("textbox", { name: "Your code" });
    await userEvent.click(box());
    await userEvent.keyboard("// mine ");
    await waitFor(() => expect(box()).toHaveTextContent("// mine"));
    await userEvent.click(canvas.getByRole("button", { name: "Close it" }));
    await expect(canvas.queryByRole("button", { name: "Get a hint" })).toBeNull();
    for (const language of ["TypeScript", "Python"]) {
      await userEvent.click(canvas.getByRole("button", { name: language }));
      const before = box().textContent;
      await userEvent.click(box());
      await userEvent.keyboard("too late");
      await expect(box().textContent).toBe(before);
      await expect(box()).toHaveAttribute("aria-readonly", "true");
    }
  },
};

/** Turned in, and past due. */
export const Closed: Story = {
  args: {
    mode: "closed",
    body: "The desk gets a note, and someone walks to the shelf.",
    hints: { hints: [{ tier: 1, text: "What does `status` say while the book is still on the shelf?" }], block: "closed" },
    turnIn: { turnedIn: "Thursday, February 4 at 8:12 PM", due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false, excuse: null },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByLabelText("Your answer")).toHaveAttribute("readonly");
    await expect(within(canvasElement).getByText("status").tagName).toBe("CODE");
  },
};

/** A hint needs something written first, and the next one needs a change. */
export const AskingForHints: Story = {
  args: { toClaude: true },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { hints: [{ tier: 1, text: "Who else has to do something before the book is at the desk?" }], block: "locked" } });
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Your account isn't sent/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Get a hint" })).toBeDisabled();
    await userEvent.type(canvas.getByLabelText("Your answer"), "They press Hold.");
    await userEvent.click(canvas.getByRole("button", { name: "Get a hint" }));
    await waitFor(() => expect(canvas.getByText(/Who else has to do something/)).toBeVisible());
    // The work was saved before the server was asked to read it.
    await expect(send).toHaveBeenCalledTimes(1);
    // The server only asks Claude for a page that said so.
    await expect(post).toHaveBeenCalledWith("/api/homework/items/sample/hints", { openedBy: "me", toClaude: true });
    await expect(canvas.getByRole("button", { name: "Get hint 2" })).toBeDisabled();
    await userEvent.type(canvas.getByLabelText("Your answer"), " A librarian looks for it.");
    await expect(canvas.getByRole("button", { name: "Get hint 2" })).toBeEnabled();
  },
};

export const TurningIn: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 422, data: { message: "There's nothing of yours to turn in yet." } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("nothing of yours"));
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-01T12:00:01.000Z" } });
    await userEvent.type(canvas.getByLabelText("Your answer"), "Done.");
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(canvas.queryByRole("alert")).toBeNull());
    await expect(post).toHaveBeenLastCalledWith("/api/homework/items/sample/submit", expect.objectContaining({ expectedUpdatedAt: "2027-02-01T12:00:00.000Z", versionId: "sample-1", openedBy: "me", lateIsFine: false }));
  },
};

/** The page after the server read it again, the way it is once `then` is true. */
const refreshes = (then: Partial<TurnInView>, props: Partial<AnswerProps> = {}): Pick<Story, "render" | "beforeEach"> => ({
  beforeEach: () => () => void routerMock.refresh.mockReset(),
  render: function Page(args) {
    const [after, setAfter] = useState(false);
    // The real one takes a moment too.
    routerMock.refresh.mockImplementation(() => void setTimeout(() => setAfter(true), 400));
    return <OnPage {...args} {...(after && props)} turnIn={{ ...args.turnIn, ...(after && then) }} />;
  },
});

/** The button is gone once it's in, so the focus goes to what says so. */
export const TurnedInIsReadOut: Story = {
  tags: ["!design-system"],
  args: { body: "Done." },
  ...refreshes({ turnedIn: "Thursday, February 4 at 8:12 PM" }),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-01T12:00:01.000Z" } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(canvas.getByText(/^Turned in Thursday/).closest("[role=status]")).toHaveFocus());
  },
};

/** The same when it's late, after the window that asks. */
export const TurnedInLateIsReadOut: Story = {
  tags: ["!design-system"],
  args: { body: "Finished at last.", turnIn: { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false, excuse: null } },
  ...refreshes({ turnedIn: "Saturday, February 6 at 9:00 AM" }, { mode: "closed" }),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-06T12:00:00.000Z" } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await userEvent.click(within(await within(document.body).findByRole("dialog")).getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(canvas.getByText(/^Turned in Saturday/).closest("[role=status]")).toHaveFocus());
  },
};

/** Nothing can change while it's on its way, and typing works again after. */
export const TurnedInSlowly: Story = {
  play: async ({ canvasElement }) => {
    let answer: (value: { status: number; data: unknown }) => void = () => {};
    post.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const canvas = within(canvasElement);
    const box = canvas.getByLabelText("Your answer");
    await userEvent.type(box, "Done.");
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(box.closest("[inert]")).not.toBeNull());
    answer({ status: 200, data: { updatedAt: "2027-02-01T12:00:01.000Z" } });
    await waitFor(() => expect(box.closest("[inert]")).toBeNull());
    await userEvent.type(box, " One more thing.");
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ expectedUpdatedAt: "2027-02-01T12:00:01.000Z" })), { timeout: 4000 });
  },
};

/** After the due date it asks first, because late work can't change. */
export const TurningInLate: Story = {
  args: { body: "Finished at last.", turnIn: { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false, excuse: null } },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-06T12:00:00.000Z" } });
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Turn it in" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  },
};

/** Something to watch, for example, with nothing to write. */
export const Tick: Story = { args: { hints: null, turnIn: { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: false, tick: true, excuse: null } } };

/** The other choice: asking to be excused, with a reason. */
export const AskingToBeExcused: Story = {
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { asked: true } });
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Ask to be excused" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(dialog.getByRole("button", { name: "Send my request" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Your reason"), "I was away for a family thing.");
    await userEvent.click(dialog.getByRole("button", { name: "Send my request" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/excuse$/), expect.objectContaining({ reason: "I was away for a family thing." })));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** Without an answer, signed out or after an error of ours, a new page would take their reason away. */
export const AskingWithoutAnAnswer: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    routerMock.refresh.mockClear();
    post.mockResolvedValueOnce(null).mockResolvedValueOnce({ status: 401, data: { message: "Sign in first." } });
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Ask to be excused" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Your reason"), "I was away for a family thing.");
    for (const wrong of ["The platform can't be reached right now. Try again in a moment.", "Sign in first."]) {
      await userEvent.click(await dialog.findByRole("button", { name: "Send my request" }));
      await waitFor(() => expect(dialog.getByRole("alert")).toHaveTextContent(wrong));
      await expect(dialog.getByLabelText("Your reason")).toHaveValue("I was away for a family thing.");
    }
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

const pastDue = { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false };
const reason = "I was away for a family thing.";

/** Their request takes the button's place, and the focus goes to it. */
export const AskedIsReadOut: Story = {
  tags: ["!design-system"],
  ...refreshes({ excuse: { status: "ASKED", reason } }),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { asked: true } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ask to be excused" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Your reason"), reason);
    await userEvent.click(dialog.getByRole("button", { name: "Send my request" }));
    await waitFor(() => expect(canvas.getByText(/^You asked to be excused/)).toHaveFocus());
  },
};

/** Taken back, so they can ask again. */
export const TakenBack: Story = {
  tags: ["!design-system"],
  args: { turnIn: { ...pastDue, pastDue: false, excuse: { status: "ASKED", reason } } },
  ...refreshes({ excuse: null }),
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { asked: false } });
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Take back my request" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Ask to be excused" })).toHaveFocus());
  },
};

export const WaitingForAnAnswer: Story = {
  args: { turnIn: { ...pastDue, pastDue: false, excuse: { status: "ASKED", reason } } },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { asked: false } });
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Take back my request" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/excuse$/), expect.objectContaining({ reason: null })));
  },
};
export const Excused: Story = {
  args: { turnIn: { ...pastDue, excuse: { status: "APPROVED", reason } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/won't be marked late/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Take back my request" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Turn this in?" });
    await expect(within(dialog).getByText("You can't change it after this.")).toBeInTheDocument();
  },
};
export const NotApproved: Story = {
  args: { turnIn: { ...pastDue, excuse: { status: "DECLINED", reason } } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/wasn't approved/)).toBeVisible();
    await expect(within(canvasElement).getByRole("button", { name: "Ask again" })).toBeEnabled();
    await expect(within(canvasElement).queryByRole("button", { name: "Take back my request" })).toBeNull();
    await expect(within(canvasElement).getByRole("button", { name: "Turn it in" })).toBeEnabled();
  },
};

const claim = (text: string, link = ""): Claim => ({ text, link });
const before: Claims = {
  agents: claim("I caught the agent leaving out a check, and asked for it before I kept the code.", "https://example.com/log/3"),
  execution: claim("I found a bug before it went out.", "https://example.com/pull/7"),
  ownership: claim("I turned “add search” into four issues before anyone wrote code, so nobody waited.", "https://example.com/issues/12"),
  collaboration: claim("I paired twice this week. Next I want to lead a review."),
  kudos: { noOne: false, people: [{ who: "Sam", helpedWith: "reading the logs", now: "I check them first" }] },
};
const OLD_LINK = `https://gist.github.com/maya/${"a1b2c3d4".repeat(4)}`;
const SAMIRA = "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11";
const OTHER_SAMIRA = "8d2f4c1a-6b7e-4f30-8a19-2c5d7e9f0b43";
const helpers = [{ name: "Priya Shah", section: "Friday" }, { name: "Sam Ortiz", section: "Friday" }, { name: "Samira Rivera", section: "Tuesday", to: SAMIRA }, { name: "Theo Park", section: "Tuesday" }];
const entry = { claims: NO_CLAIMS, helpers, before: [{ submissionId: "e1", week: 2, claims: before }] };

/** The weekly entry: a claim for each dimension, and the entries from other weeks. */
export const WeeklyEntry: Story = {
  args: { hints: null, entry },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const execution = within(canvas.getByRole("group", { name: "Execution" }));
    await userEvent.type(execution.getByLabelText("What you did, and why it's strong"), "I found a bug before it went out.");
    await userEvent.type(execution.getByLabelText("A link that shows it"), "example");
    await expect(execution.getByText(/isn't a whole web address yet/)).toBeVisible();
    await userEvent.clear(execution.getByLabelText("A link that shows it"));
    await userEvent.type(execution.getByLabelText("A link that shows it"), "https://example.com/pull/7");
    const collaboration = within(canvas.getByRole("group", { name: "Collaboration" }));
    await expect(collaboration.getByLabelText("A link that shows it")).toHaveAccessibleDescription(/A review that caught a bug/);
    await userEvent.type(collaboration.getByLabelText("What you did, and why it's strong"), "I paired twice.");
    const help = within(canvas.getByRole("group", { name: "Who helped you this week, and how?" }));
    const first = within(help.getByRole("group", { name: "Person 1" }));
    const who = first.getByRole("combobox", { name: "Who helped you" });
    await userEvent.click(who);
    await expect(first.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["No one this week", "Priya ShahFriday", "Sam OrtizFriday", "Samira RiveraTuesday", "Theo ParkTuesday"]);
    await userEvent.type(who, "sam");
    await expect(first.getAllByRole("option")).toHaveLength(2);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(who).toHaveValue("Samira Rivera");
    await expect(first.queryByRole("listbox")).toBeNull();
    await userEvent.type(first.getByLabelText("What they helped you with"), "my pull request");
    await userEvent.type(first.getByLabelText("What's different now"), "I write smaller ones");
    await userEvent.click(help.getByRole("button", { name: "Add another person" }));
    const second = within(help.getByRole("group", { name: "Person 2" }));
    await expect(second.getByLabelText("Who helped you")).toHaveFocus();
    // Someone who isn't a fellow, and no one isn't an answer next to a person.
    await userEvent.type(second.getByLabelText("Who helped you"), "No");
    await expect(second.queryByRole("option")).toBeNull();
    await userEvent.type(second.getByLabelText("Who helped you"), "ra, a mentor");
    await expect(second.getByText(/You can still use it/)).toBeVisible();
    await userEvent.type(second.getByLabelText("What they helped you with"), "my demo");
    await userEvent.type(second.getByLabelText("What's different now"), "it's shorter");
    await expect(first.getByText("Samira Rivera can read this on their own page once you turn it in.")).toBeVisible();
    const people = [{ who: "Samira Rivera", helpedWith: "my pull request", now: "I write smaller ones", to: SAMIRA }, { who: "Nora, a mentor", helpedWith: "my demo", now: "it's shorter" }];
    const claims = { agents: claim(""), execution: claim("I found a bug before it went out.", "https://example.com/pull/7"), ownership: claim(""), collaboration: claim("I paired twice."), kudos: { noOne: false, people } };
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims })), { timeout: 3_000 });
    await expect(canvas.getByRole("link", { name: "https://example.com/issues/12" })).toHaveAttribute("rel", "noopener noreferrer");
  },
};

/** Saving stopped, and the entry is longer than the screen. The note stays in sight and never on top of the box they're in. */
export const NotSavingOnALongPage: Story = {
  parameters: { about: "Type something. It can't be saved, so the note stays at the bottom of the screen until it works again." },
  args: { hints: null, entry: { claims: before, before: [], helpers: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const note = canvas.getByTestId("save-note");
    const boxes = canvas.getAllByRole("textbox");
    send.mockResolvedValue(null);
    await userEvent.type(boxes[0]!, "!");
    await waitFor(() => expect(note).toHaveTextContent("Can't save to CTP right now"), { timeout: 4000 });
    const place = (part: Element) => part.getBoundingClientRect();
    await expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight + 200);
    window.scrollTo(0, 0);
    await waitFor(() => expect(Math.abs(place(note).bottom - window.innerHeight)).toBeLessThan(2));
    for (const box of boxes) {
      box.focus();
      await expect(place(box).bottom).toBeLessThanOrEqual(place(note).top);
    }
    send.mockResolvedValue({ updatedAt: "2027-02-01T12:00:00.000Z" });
    await waitFor(() => expect(note).toHaveTextContent("Saved"), { timeout: 8000 });
    await expect(getComputedStyle(note).position).toBe("static");
    await waitFor(() => expect(document.documentElement.style.scrollPaddingBottom).toBe(""));
  },
};

/** The code box scrolls by itself, and its cursor stays above the note too. */
export const NotSavingCode: Story = {
  tags: ["!design-system"],
  args: { ...Code.args, hints: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const note = canvas.getByTestId("save-note");
    send.mockResolvedValue(null);
    await userEvent.click(canvas.getByRole("textbox", { name: "Your code" }));
    await userEvent.keyboard("x");
    await waitFor(() => expect(note).toHaveTextContent("Can't save to CTP right now"), { timeout: 4000 });
    await userEvent.keyboard("{Enter}".repeat(50));
    await waitFor(() => expect(canvasElement.querySelector(".cm-cursor")!.getBoundingClientRect().bottom).toBeLessThanOrEqual(note.getBoundingClientRect().top));
  },
};

/** Turns pasted before there was a list to pick from. They can still change them, and a key is hidden at once. */
export const WeeklyEntryPastedTurns: Story = {
  args: { hints: null, entry: { ...entry, claims: { ...NO_CLAIMS, agents: { text: "", link: "", turns: "You: Why?" } }, before: [{ submissionId: "e2", week: 1, claims: { ...before, agents: { text: "I asked for a test first.", link: "", turns: "You: Write the test first.\n\nAgent: Here it is, and it fails." } } }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const agents = within(canvas.getByRole("group", { name: "Agents" }));
    await expect(agents.queryByLabelText("A link that shows it")).toBeNull();
    const turns = agents.getByLabelText("Turns you pasted");
    await userEvent.clear(turns);
    await userEvent.paste("You: Why did it fail?\nAgent: The password: hunter2 was wrong.");
    await expect(turns).toHaveValue("You: Why did it fail?\nAgent: The password: [hidden] was wrong.");
    await userEvent.type(turns, " token: abc");
    await userEvent.tab();
    const hidden = "You: Why did it fail?\nAgent: The password: [hidden] was wrong. token: [hidden]";
    await expect(turns).toHaveValue(hidden);
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...NO_CLAIMS, agents: { text: "", link: "", turns: hidden } } })), { timeout: 3_000 });
    const before = canvas.getByText(/Agent: Here it is, and it fails/);
    await expect(before).not.toBeVisible();
    await userEvent.click(within(canvas.getByRole("region", { name: "Your entries from other weeks" })).getByText("Week 1"));
    await expect(before).toBeVisible();
  },
};

const WHO = "entry-example";
const work: EntryWorkFor = {
  level: 2,
  week: 3,
  items: [
    { itemId: "sample-umbrellas", week: 3, href: "/homework/week/3/lost-umbrellas", title: "Lost umbrellas", kind: "CODE", state: "turned-in", submissionId: "s1" },
    { itemId: "sample-vet", week: 3, href: "/homework/week/3/vets-cards", title: "The vet's cards", kind: "WRITING", state: "started", submissionId: null },
    { itemId: "sample-plants", week: 2, href: "/homework/week/2/thirsty-plants", title: "Thirsty plants", kind: "CODE", state: "turned-in-late", submissionId: "s2" },
  ],
  homework: [
    { itemId: "sample-umbrellas", week: 3, title: "Lost umbrellas", href: "/homework/week/3/lost-umbrellas", type: "tables" },
    { itemId: "sample-plants", week: 2, title: "Thirsty plants", href: null, type: "tables" },
  ],
  activity: {
    sprint: 1,
    roles: ["TPM"],
    standups: [{ week: 4, team: "Night Owls", note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: null }],
    gitHub: {
      created: [["21", "Search by name", "merged"], ["25", "Subway directions", "draft"], ["20", "A darker map", "closed"]].map(([number, title, state]) => ({ link: `https://github.com/example-night-owls/study-map/pull/${number}`, number: Number(number), title: title!, state: state as "merged", isPrivate: false })),
      reviewed: [{ link: "https://github.com/example-night-owls/study-map/pull/22", number: 22, title: "Quiet hours", state: "open", isPrivate: false }],
      commented: [{ link: "https://github.com/example-paper-boats/harbor/pull/4", number: 4, title: "Pull request", state: null, isPrivate: true }],
    },
    without: ["Paper Boats"],
  },
};
const SAID = [
  { position: 1, kind: "MESSAGE", tier: null, text: "Do two people with the same name count as one?" },
  { position: 2, kind: "ANSWER", tier: null, text: "Good question. They don't. How would you tell them apart?" },
  { position: 3, kind: "MESSAGE", tier: null, text: "I'll go by their id. My secret token: made-up-one" },
];
const clearKept = () => Object.keys(localStorage).filter((key) => key.includes(WHO)).forEach((key) => localStorage.removeItem(key));
const withChat = () => {
  clearKept();
  localStorage.setItem(chatKey(WHO, "sample-umbrellas"), JSON.stringify(SAID));
  return clearKept;
};
const twoSided = { hints: null, userId: WHO, toClaude: true, entry: { claims: NO_CLAIMS, helpers, before: [], work } };

/** Their week on the left, for them alone, and the entry on the right. Turns go over only when they add them. */
export const WeeklyEntryFromTheirWork: Story = {
  args: twoSided,
  beforeEach: withChat,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Only you see this list/)).toBeVisible();
    // Each one opens its own page, also when it isn't turned in yet.
    await expect(canvas.getByRole("link", { name: "The vet's cards" })).toHaveAttribute("href", "/homework/week/3/vets-cards");
    // Homework they turned in goes in a part they choose.
    await expect(canvas.queryByRole("button", { name: "Use The vet's cards" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Use Lost umbrellas" }));
    await userEvent.click(within(canvas.getByRole("group", { name: "Put Lost umbrellas in" })).getByRole("button", { name: "Execution" }));
    await expect(within(canvas.getByRole("group", { name: "Execution" })).getByLabelText("A link that shows it")).toHaveValue("/homework/review/s1");
    await expect(canvas.getByText("In Execution")).toBeVisible();
    // The same for what they did on GitHub, by its number.
    await expect(canvas.getByText(/^Your role in Sprint 1: TPM\./)).toBeVisible();
    await expect(canvas.getByText(/That can be for the level you're at or a lower one/)).toBeVisible();
    // Drafts and closed ones are there too, and each opens on GitHub.
    const opened = within(canvas.getByRole("region", { name: "You opened" }));
    for (const state of ["Merged", "Draft", "Closed, not merged"]) await expect(opened.getByText(state)).toBeVisible();
    await expect(opened.getByRole("link", { name: "#25 Subway directions (opens in a new tab)" })).toHaveAttribute("href", "https://github.com/example-night-owls/study-map/pull/25");
    await expect(canvas.getByText(/can open a private repo/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Use #22 Quiet hours" }));
    // A review fits Collaboration best, so that's first.
    await expect(within(canvas.getByRole("group", { name: "Put #22 Quiet hours in" })).getAllByRole("button")[0]).toHaveTextContent("Collaboration");
    await userEvent.click(within(canvas.getByRole("group", { name: "Put #22 Quiet hours in" })).getByRole("button", { name: "Collaboration" }));
    await expect(within(canvas.getByRole("group", { name: "Collaboration" })).getByLabelText("A link that shows it")).toHaveValue("https://github.com/example-night-owls/study-map/pull/22");
    await expect(canvas.getByText(/^We can't see the repo of Paper Boats/)).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Standup, Week 4, Night Owls" })).getByText("Drew the tables.")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: /^Pick a part of Lost umbrellas/ }));
    await expect(canvas.getByRole("heading", { name: "Lost umbrellas" })).toHaveFocus();
    const chat = within(canvas.getByRole("region", { name: "The chat" }));
    const [first, second, third] = chat.getAllByRole("checkbox");
    await userEvent.click(first!);
    await userEvent.click(third!);
    const preview = within(canvas.getByRole("group", { name: "Turns to add" }));
    await expect(preview.getByText("I'll go by their id. My secret token: [hidden]")).toBeVisible();
    await expect(preview.getByText("[Part of the chat is left out here]")).toBeVisible();
    await expect(second).not.toBeChecked();
    await userEvent.click(preview.getByRole("button", { name: "Add these 2 turns to Agents" }));
    const agents = within(canvas.getByRole("group", { name: "Agents" }));
    await expect(agents.getByText("From an interviewer chat, picked by you")).toBeVisible();
    await expect(canvas.getByText("In Agents")).toBeVisible();
    const picked = [{ from: "interview", turns: [{ who: "You", text: "Do two people with the same name count as one?" }, { who: "You", text: "I'll go by their id. My secret token: [hidden]", gap: true }] }];
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...NO_CLAIMS, agents: { ...NO_CLAIMS.agents, picked }, execution: { text: "", link: "/homework/review/s1" }, collaboration: { text: "", link: "https://github.com/example-night-owls/study-map/pull/22" } } })), { timeout: 3_000 });
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(agents.getByRole("button", { name: "Take it out" }));
    await expect(agents.queryByText("From an interviewer chat, picked by you")).toBeNull();
  },
};

/** Paste a session, cut what's private, and ask where the good turns are. Claude gets that text and nothing else. */
export const WeeklyEntryFromASession: Story = {
  args: twoSided,
  beforeEach: () => {
    clearKept();
    return clearKept;
  },
  play: async ({ canvasElement }) => {
    const moment = "Agent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.";
    post.mockResolvedValue({ status: 200, data: { advice: { moments: [{ turns: moment, why: "You kept the change small." }], advice: "Say which files it may touch first.", written: false } } });
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: /^Help with adding a coding session/ })).toHaveAttribute("href", "/docs/self-advocacy#adding-a-coding-session");
    await userEvent.click(canvas.getByRole("button", { name: "Add a coding session" }));
    await expect(canvas.getByText("/export session.txt")).toBeVisible();
    await userEvent.click(canvas.getByLabelText("The whole session"));
    await userEvent.paste(`You: ${"Add a search box to the list of parts. ".repeat(6)}\n\n${moment}\nPASSWORD=made-up`);
    await userEvent.click(canvas.getByRole("button", { name: "Look it over" }));
    const ready = await canvas.findByLabelText<HTMLTextAreaElement>("Cut anything private");
    await expect(ready.value).toContain("PASSWORD=[hidden]");
    await expect(canvas.getByText(/This browser keeps it for 30 days/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Pick turns from it" }));
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Find good turns with AI" }));
    await expect(await canvas.findByText("Suggested: You kept the change small.")).toBeVisible();
    await expect(post).toHaveBeenCalledWith(expect.stringMatching(/\/log$/), expect.objectContaining({ from: "session" }));
    await expect(JSON.stringify(post.mock.calls)).not.toContain("made-up");
    // It picks nothing by itself.
    await expect(canvas.getByText("0 turns picked")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "All your work" }));
    await expect(canvas.getByRole("heading", { name: "Your work this week" })).toHaveFocus();
    await expect(canvas.getByRole("button", { name: /^Pick a part of Coding session/ })).toBeVisible();
  },
};

/** When Claude can't be asked, there's a list of what to look for. */
export const WeeklyEntryWithoutAi: Story = {
  args: { ...twoSided, toClaude: false },
  beforeEach: withChat,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Pick a part of Lost umbrellas/ }));
    await expect(canvas.queryByRole("button", { name: "Find good turns with AI" })).toBeNull();
    await expect(canvas.getByText("Look for a moment like one of these:")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(canvas.getByRole("heading", { name: "Your work this week" })).toBeVisible();
  },
};

/** A link from before there were turns. They can take it out. */
export const WeeklyEntryWithAnOldLink: Story = {
  args: { hints: null, entry: { claims: { ...before, agents: claim("I asked for a check.", OLD_LINK) }, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const agents = within(within(canvasElement).getByRole("group", { name: "Agents" }));
    await expect(agents.getByRole("link", { name: OLD_LINK })).toBeVisible();
    await userEvent.click(agents.getByRole("button", { name: "Remove the link" }));
    await expect(agents.queryByRole("link", { name: OLD_LINK })).toBeNull();
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...before, agents: { text: "I asked for a check.", link: "" } } })), { timeout: 3_000 });
  },
};

/** A full box takes no more letters, and what was at the end stays. */
export const WeeklyEntryFullOfTurns: Story = {
  args: { hints: null, entry: { claims: { ...before, agents: { text: "I asked again.", link: "", turns: `${"a ".repeat(MAX_TURNS_CHARS / 2 - 2)}end.` } }, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const turns = within(canvasElement).getByLabelText<HTMLTextAreaElement>("Turns you pasted");
    const full = turns.value;
    await userEvent.type(turns, "b", { initialSelectionStart: 1, initialSelectionEnd: 1 });
    await expect(turns).toHaveValue(full);
    await expect(full).toHaveLength(MAX_TURNS_CHARS);
  },
};

/** No one helped: it's in the list of names, and picking someone after all brings back what they typed. */
export const WeeklyEntryNoOneHelped: Story = {
  args: { hints: null, entry: { claims: before, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const help = within(within(canvasElement).getByRole("group", { name: "Who helped you this week, and how?" }));
    const who = help.getByRole("combobox", { name: "Who helped you" });
    await userEvent.click(who);
    await userEvent.click(help.getByRole("option", { name: "No one this week" }));
    await expect(who).toHaveValue("No one this week");
    await expect(help.queryByLabelText("What they helped you with")).toBeNull();
    await expect(help.getByText(/will check in with you/)).toBeVisible();
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...before, kudos: { noOne: true, people: [] } } })), { timeout: 3_000 });
    await userEvent.click(who);
    await userEvent.click(help.getByRole("option", { name: /Theo Park/ }));
    await expect(help.getByLabelText("What they helped you with")).toHaveValue("reading the logs");
    await userEvent.click(who);
  },
};

/** A name they type doesn't go to anyone, also when it's exactly a fellow's. Two with the same words are told apart by who was picked. */
export const WeeklyEntryTypedOrPicked: Story = {
  tags: ["!design-system"],
  args: { hints: null, entry: { claims: { ...before, kudos: NO_CLAIMS.kudos }, helpers: [...helpers, { name: "Samira Rivera", section: "Friday", to: OTHER_SAMIRA }], before: [] } },
  play: async ({ canvasElement }) => {
    const help = within(within(canvasElement).getByRole("group", { name: "Who helped you this week, and how?" }));
    const who = help.getByRole("combobox", { name: "Who helped you" });
    const saved = (kudo: object) => waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: expect.objectContaining({ kudos: { noOne: false, people: [{ helpedWith: "", now: "", ...kudo }] } }) })), { timeout: 3_000 });
    await userEvent.type(who, "Samira Rivera");
    await userEvent.keyboard("{Escape}");
    await expect(help.queryByText(/can read this/)).toBeNull();
    await saved({ who: "Samira Rivera" });
    await userEvent.clear(who);
    await userEvent.click(help.getByRole("option", { name: /Samira Rivera ?Friday/ }));
    await expect(help.getByText("Samira Rivera can read this on their own page once you turn it in.")).toBeVisible();
    await saved({ who: "Samira Rivera", to: OTHER_SAMIRA });
    // Changing the name takes it back.
    await userEvent.type(who, "a");
    await expect(help.queryByText(/can read this/)).toBeNull();
    await saved({ who: "Samira Riveraa" });
  },
};

/** Typed by hand it's the same answer, and typing over it starts a name. */
export const WeeklyEntryNoOneTyped: Story = {
  args: { hints: null, entry: { claims: { ...before, kudos: NO_CLAIMS.kudos }, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const help = within(within(canvasElement).getByRole("group", { name: "Who helped you this week, and how?" }));
    const who = help.getByRole("combobox", { name: "Who helped you" });
    await userEvent.type(who, "no one");
    await expect(help.getByLabelText("What they helped you with")).toBeVisible();
    await userEvent.tab();
    await expect(who).toHaveValue("No one this week");
    await expect(help.getByText(/will check in with you/)).toBeVisible();
    await userEvent.type(who, "{Backspace}");
    await expect(who).toHaveValue("");
    await userEvent.type(who, "Nora");
    await expect(who).toHaveValue("Nora");
    await expect(help.getByLabelText("What they helped you with")).toBeVisible();
  },
};

export const WeeklyEntryClosed: Story = {
  args: { mode: "closed", hints: null, entry: { ...entry, claims: before }, turnIn: { ...pastDue, turnedIn: "Thursday, February 4 at 8:12 PM", excuse: null } },
  play: async ({ canvasElement }) => {
    const agents = within(within(canvasElement).getByRole("group", { name: "Agents" }));
    await expect(agents.getByLabelText("What you did, and why it's strong")).toHaveAttribute("readonly");
    await expect(within(canvasElement).queryByText("Your work this week")).toBeNull();
  },
};

/** An Interview Prep Task: the work is in a repo, and only its link is turned in. */
export const PullLink: Story = {
  args: { hints: null, repo: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByLabelText("Link to your pull request");
    await userEvent.type(link, "https://github.com/example/notes");
    await expect(link).toHaveAccessibleDescription(/isn't the link to a pull request yet/);
    await userEvent.clear(link);
    await userEvent.type(link, "https://github.com/example/notes/pull/1");
    await expect(link).toHaveAccessibleDescription(/Check that your TA can open it/);
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ body: "https://github.com/example/notes/pull/1" })), { timeout: 4000 });
  },
};

/** For someone with a project: no due date, and nothing to be excused from. */
export const OptionalTask: Story = {
  args: { hints: null, repo: true, turnIn: { turnedIn: null, due: null, pastDue: false, tick: false, excuse: null, optional: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This one is optional/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
  },
};

/** Turned in when it was still the link to a repo. It stays as it is, and only a new one has to be a pull request. */
export const RepoLinkFromBefore: Story = {
  args: { hints: null, repo: true, body: "https://github.com/example/notes", updatedAt: "2027-02-01T12:00:00.000Z", turnIn: { turnedIn: "Monday, February 1 at 12:00 PM", due: "Friday, February 5 at 3:00 PM", pastDue: false, tick: false, excuse: null } },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByLabelText("Link to your pull request");
    await expect(link).toHaveAccessibleDescription(/Check that your TA can open it/);
    await userEvent.type(link, "/pulls");
    await expect(link).toHaveAccessibleDescription(/isn't the link to a pull request yet/);
  },
};

/** An interview problem: the problem and the interviewer on the left, the code on the right. */
export const WithTheInterviewer: Story = {
  args: {
    ...Code.args,
    hints: null,
    toClaude: true,
    beside: <p>Find the longest name in the list.</p>,
    interview: { hints: [], sent: 0, out: null, common: null, stuck: "empty", done: "empty", closed: false },
  },
  decorators: [(Story) => (
    <div className="w-[70rem] max-w-none">
      <Story />
    </div>
  )],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const log = canvas.getByRole("log", { name: "Chat with the interviewer" });
    await expect(within(log).getByText("Find the longest name in the list.")).toBeVisible();
    const [chat, run] = [log, canvas.getByRole("button", { name: "Run" })].map((part) => part.getBoundingClientRect());
    if (window.innerWidth >= 1024) await expect(chat!.right).toBeLessThan(run!.left);
  },
};

const failsOnce: RunEvent[] = [
  { type: "started" },
  ...SAMPLE_TESTS.tests.map((_, index): RunEvent => ({ type: "test-finished", index, result: index === 0 ? { status: "failed", got: "null", expected: "Benjamin" } : { status: "passed", got: "", expected: "" } })),
  { type: "ended", end: { status: "finished" } },
];

/** The interviewer hears which tests pass, until the code changes. Never what the code gave back. */
export const InterviewerHearsTheTests: Story = {
  parameters: { about: "The interviewer knows which tests pass on the code as it is now. After a change, they have to run again. The reply is written already." },
  args: {
    ...WithTheInterviewer.args,
    itemId: "tests",
    makeRunner: () => ({
      warm: () => {},
      dispose: () => {},
      run: (_input, onEvent) => {
        setTimeout(() => failsOnce.forEach(onEvent), 0);
        return { ended: Promise.resolve({ status: "finished" }), stop: () => {} };
      },
    }),
  },
  decorators: WithTheInterviewer.decorators,
  beforeEach: () => {
    localStorage.removeItem(chatKey("me", "tests"));
    let position = 0;
    post.mockImplementation(async (_path, body) => {
      const { text } = body as { text: string };
      const said = [{ position: (position += 1), kind: "MESSAGE", text, tier: null }, { position: (position += 1), kind: "QUESTION", text: "What does the first test check?", tier: null }];
      return { status: 200, data: { interview: WithTheInterviewer.args!.interview, said } };
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sent = () => post.mock.calls.filter(([path]) => path.endsWith("/chat")).map(([, body]) => (body as { testRun?: { outcomes: string[] } }).testRun);
    const say = async (text: string, count: number) => {
      await userEvent.type(canvas.getByLabelText("Your message"), text);
      await userEvent.click(canvas.getByRole("button", { name: "Send" }));
      await waitFor(() => expect(canvas.getAllByText("What does the first test check?")).toHaveLength(count));
    };
    await userEvent.click(canvas.getByText("More about this chat"));
    await expect(canvas.getByText(/Claude also gets which tests pass/)).toBeVisible();
    await say("Where do I start?", 1);
    await userEvent.click(canvas.getByRole("button", { name: "Run tests" }));
    await waitFor(() => expect(canvas.getByText(/of \d+ tests pass/)).toBeVisible());
    await say("What about now?", 2);
    await userEvent.type(canvas.getByLabelText("Your code"), "# try");
    await say("I changed it", 3);
    const ran = { versionId: "sample-1", codeMark: expect.any(String), outcomes: SAMPLE_TESTS.tests.map((_, index) => (index === 0 ? "failed" : "passed")) };
    await expect(sent()).toEqual([undefined, ran, undefined]);
  },
};

/** Before its scripts run, they can read the problem and scroll it, and only what sends something is off. */
export const InterviewerBeforeItLoads: Story = {
  args: { ...WithTheInterviewer.args, code: null },
  render: () => <div data-testid="from-server" />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    canvas.getByTestId("from-server").innerHTML = renderToString(<Answer {...args} />);
    await expect(canvas.getByText("Find the longest name in the list.").closest("[inert]")).toBeNull();
    await expect(canvas.getByLabelText("Your message").closest("[inert]")).not.toBeNull();
  },
};

const ADD_BOOKS = { do: "add_table", table: "books", columns: ["title"], to: "", label: "", from_column: "", to_column: "" };
/** What the platform answers in one chat: `draw` when there's something to draw, and then the changes. */
const inOneChat = (reply: string, { draw = true, answer = { changes: [ADD_BOOKS], leftOut: false } as object, diagram = undefined as number | undefined } = {}) => () => {
  localStorage.removeItem(chatKey("me", "oneChat"));
  let position = 0;
  post.mockImplementation(async (path, body) => {
    if (path.endsWith("/drawing")) return { status: 200, data: answer };
    const { text, openDiagram } = body as { text: string; openDiagram?: number };
    const said = [{ position: (position += 1), kind: "MESSAGE", text, tier: null }, { position: (position += 1), kind: "ANSWER", text: reply, tier: null }];
    return { status: 200, data: { interview: { ...WithTheInterviewer.args!.interview!, sent: position / 2 }, said, draw, diagram: diagram ?? openDiagram ?? 1 } };
  });
  return () => localStorage.removeItem(chatKey("me", "oneChat"));
};

/** A design problem has one chat. It draws what they say, answers what they ask, or does both. */
export const DrawingWithTheInterviewer: Story = {
  parameters: { about: "Say what's in your design, and press Use this. The reply is written already." },
  args: { ...WithTheInterviewer.args, itemId: "oneChat", userId: "me", code: null, drawing: { answers: [], type: "tables" }, beside: <p>Draw the tables for a library.</p> },
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("Yes, a book can have two authors."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const place = (part: HTMLElement) => part.getBoundingClientRect();
    const log = canvas.getByRole("log", { name: "Chat with the interviewer" });
    const drawing = canvas.getByRole("group", { name: /^Your diagram/ });
    await expect(within(log).getByText("Draw the tables for a library.")).toBeVisible();
    // Only this chat, and the forms are there too.
    await expect(canvas.queryByLabelText("What to draw")).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Palette" })).toBeVisible();
    if (window.innerWidth >= 1024) await expect(place(log).right).toBeLessThan(place(drawing).left);

    await userEvent.type(canvas.getByLabelText("Your message"), "A books table with title. Can one have two authors?{Enter}");
    await waitFor(() => expect(within(log).getByText("Yes, a book can have two authors.")).toBeVisible());
    await expect(await within(log).findByText("How it would look")).toBeVisible();
    await expect(within(drawing).queryByText("books")).toBeNull();
    await expect(post).toHaveBeenLastCalledWith("/api/homework/items/oneChat/drawing", { openedBy: "me", text: "A books table with title. Can one have two authors?", diagram: { type: "tables", nodes: [], edges: [] }, earlier: [] });
    await userEvent.click(within(log).getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(within(drawing).getByText("books")).toBeInTheDocument());
    await expect(within(log).getByText("It's in your drawing.")).toBeVisible();
    await userEvent.click(await within(log).findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(within(drawing).queryByText("books")).toBeNull());
    await expect(within(log).getByText("Undone.")).toBeVisible();
    await expect(canvas.getByLabelText("Your message")).toHaveFocus();
  },
};

/** The interviewer hears what changed in the drawing since the message before, so it doesn't take back what was right then. */
export const ChangingTheDrawingInBetween: Story = {
  tags: ["!design-system"],
  args: { ...DrawingWithTheInterviewer.args, drawing: { answers: ["Books", "Loans"].map((title) => ({ title, explanation: "", diagram: { nodes: [], edges: [] } })), type: "tables" } },
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("There's no books table."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const say = (text: string) => userEvent.type(canvas.getByLabelText("Your message"), `${text}{Enter}`);
    const sent = () => post.mock.calls.filter(([path]) => path.endsWith("/chat")).map(([, body]) => body as { changed?: string[]; kept: { changed?: string[] }[] });
    await say("a books table with title");
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await say("And now?");
    await waitFor(() => expect(sent()).toHaveLength(2));
    await expect(sent()[0]).not.toHaveProperty("changed");
    await expect(sent()[1]!.changed).toEqual(["Diagram 1: Added the table books: title"]);

    // Undo is a change too, and so is a diagram that's gone. The older change goes along where it was.
    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await expect(await canvas.findByRole("heading", { name: "Your diagram" })).toBeVisible();
    await say("And without it?");
    await waitFor(() => expect(sent()).toHaveLength(3));
    await expect(sent()[2]!.changed).toEqual(["Removed what was Diagram 1, Books, with books", "What was Diagram 2, Loans is Diagram 1 now"]);
    await expect(sent()[2]!.kept.map(({ changed }) => changed ?? null)).toEqual([null, null, ["Diagram 1: Added the table books: title"], null]);
  },
};

/** The same when a diagram goes while the interviewer is still answering. */
export const RemovingADrawingWhileItAnswers: Story = {
  tags: ["!design-system"],
  args: ChangingTheDrawingInBetween.args,
  decorators: WithTheInterviewer.decorators,
  beforeEach: () => {
    const after = inOneChat("One moment.", { draw: false })();
    const answer = post.getMockImplementation()!;
    // It waits until the first diagram is gone.
    post.mockImplementation(async (path, body) => {
      if ((body as { text?: string }).text === "Is this enough?") await waitFor(() => expect(within(document.body).queryByRole("tab", { name: "Diagram 1: Books (Database)" })).toBeNull());
      return answer(path, body);
    });
    return after;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const say = (text: string) => userEvent.type(canvas.getByLabelText("Your message"), `${text}{Enter}`);
    const sent = () => post.mock.calls.filter(([path]) => path.endsWith("/chat")).map(([, body]) => body as { changed?: string[] });
    await say("Is this enough?");
    await waitFor(() => expect(sent()).toHaveLength(1));
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await expect(await canvas.findByText("One moment.")).toBeVisible();
    await say("And now?");
    await waitFor(() => expect(sent()).toHaveLength(2));
    await expect(sent()[1]!.changed).toEqual(["Removed what was Diagram 1, Books", "What was Diagram 2, Loans is Diagram 1 now"]);
  },
};

/** What they didn't put in goes along with the next message, so the interviewer knows. */
export const AskingAboutADrawing: Story = {
  tags: ["!design-system"],
  args: DrawingWithTheInterviewer.args,
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("Here's what I made of that."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByLabelText("Your message");
    await userEvent.type(box, "a books table with title{Enter}");
    await userEvent.click(await canvas.findByRole("button", { name: "Don't use it" }));
    await expect(canvas.getByText("Not used.")).toBeVisible();
    await userEvent.type(box, "Is that enough?{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/homework/items/oneChat/chat", expect.objectContaining({ text: "Is that enough?", notPutIn: [expect.stringContaining("books")] })));
  },
};

/** Out of messages. What they say still gets drawn, and nothing goes to the interviewer. */
export const DrawingPastTheMessages: Story = {
  parameters: { about: "Every message for the interviewer is used. You can still say what to draw." },
  args: { ...DrawingWithTheInterviewer.args, drawing: { answers: [], type: "tables" }, interview: { hints: [], sent: 30, out: "problem-limit", common: [{ question: "Can a book have two authors?", answer: "It can." }], stuck: "empty", done: "finished", closed: false } },
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat(""),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You can also still say what to draw/)).toBeVisible();
    await userEvent.type(canvas.getByLabelText("What to draw"), "a books table with title{Enter}");
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await waitFor(() => expect(canvas.getByText("It's in your drawing.")).toBeVisible());
    for (const [path] of post.mock.calls) await expect(path).toContain("/drawing");
  },
};

/** Each drawing has a tab, and the chat draws in the one that's open. */
export const TwoDrawings: Story = {
  parameters: { about: "Two diagrams, each in a tab, and one chat. What you say goes in the one that's open. The reply is written already." },
  args: { ...DrawingWithTheInterviewer.args, drawing: { answers: ["Books", "Loans"].map((title) => ({ title, explanation: "", diagram: { nodes: [], edges: [] } })), type: "tables" } },
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("Here's what I made of that."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const drawing = (number: number) => canvas.getByRole("group", { name: new RegExp(`^Diagram ${number}`), hidden: true });
    const second = canvas.getByRole("tab", { name: "Diagram 2: Loans (Database)" });
    await expect(canvas.getByText("Drawing on Diagram 1: Books")).toBeVisible();
    await expect(drawing(2)).not.toBeVisible();
    await userEvent.click(second);
    await expect(canvas.getByText("Drawing on Diagram 2: Loans")).toBeVisible();
    await userEvent.type(canvas.getByLabelText("Your message"), "a books table with title{Enter}");
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await waitFor(() => expect(within(drawing(2)).getByText("books")).toBeInTheDocument());
    await expect(within(drawing(1)).queryByText("books")).toBeNull();
    await expect(post).toHaveBeenCalledWith("/api/homework/items/oneChat/chat", expect.objectContaining({ openDiagram: 2 }));

    // Undo is about the drawing the change went in, whichever is open.
    await userEvent.click(canvas.getByRole("tab", { name: "Diagram 1: Books (Database)" }));
    await expect(canvas.getByText("On Diagram 2: Loans")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(within(drawing(2)).queryByText("books")).toBeNull());
    await expect(second).toHaveAttribute("aria-selected", "true");
  },
};

/** A message can name another one. Its tab opens, and it's drawn there. */
export const NamingAnotherDrawing: Story = {
  tags: ["!design-system"],
  args: TwoDrawings.args,
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("Here's what I made of that.", { diagram: 2 }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "a books table with title, in the loans one{Enter}");
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Diagram 2: Loans (Database)" })).toHaveAttribute("aria-selected", "true"));
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await waitFor(() => expect(within(canvas.getByRole("group", { name: /^Diagram 2/ })).getByText("books")).toBeInTheDocument());

    // Without the first one, the change is still about the same drawing.
    await userEvent.click(canvas.getByRole("tab", { name: "Diagram 1: Books (Database)" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await expect(await canvas.findByRole("heading", { name: "Your diagram" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(within(canvas.getByRole("group", { name: /^Your diagram\./ })).queryByText("books")).toBeNull());
  },
};

/** The chat stays when its drawing goes, and what it showed can't go anywhere else. */
export const RemovingItsDrawing: Story = {
  tags: ["!design-system"],
  args: TwoDrawings.args,
  decorators: WithTheInterviewer.decorators,
  beforeEach: inOneChat("Here's what I made of that."),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "a books table with title{Enter}");
    await expect(await canvas.findByRole("button", { name: "Use this" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await expect(await canvas.findByText("On a diagram you removed")).toBeVisible();
    await expect(canvas.getByText("a books table with title")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Use this" })).toBeNull();

    // Undo brings the drawing back, and then the change can go in after all.
    await userEvent.click(canvas.getByRole("button", { name: "Undo removing the diagram" }));
    await expect(await canvas.findByText("On Diagram 1: Books")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(within(canvas.getByRole("group", { name: /^Diagram 1/ })).getByText("books")).toBeInTheDocument());
    // The interviewer doesn't hear that it was gone.
    await userEvent.type(canvas.getByLabelText("Your message"), "And now?{Enter}");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/homework/items/oneChat/chat", expect.objectContaining({ text: "And now?", changed: ["Diagram 1: Added the table books: title"] })));
  },
};

/** The router stopped after the reply. The reply stays, and the forms still work. */
export const OnlyTheReplyCame: Story = {
  tags: ["!design-system"],
  args: DrawingWithTheInterviewer.args,
  decorators: WithTheInterviewer.decorators,
  beforeEach: () => {
    const after = inOneChat("Yes, it can.")();
    const both = post.getMockImplementation()!;
    post.mockImplementation(async (path, body) => (path.endsWith("/drawing") ? { status: 409, data: { message: "That's all 30 for today." } } : both(path, body)));
    return after;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your message"), "a books table. Can it be empty?{Enter}");
    await waitFor(() => expect(canvas.getByText("That's all 30 for today.")).toBeVisible());
    await expect(canvas.getByText("Yes, it can.")).toBeVisible();
  },
};

/** A TA or an instructor sees the drawing the way fellows do, with the chat. Nothing they say in it is sent. */
export const LookingAtADrawing: Story = {
  args: { mode: "look", toClaude: true, code: null, drawing: { answers: [], type: "tables" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
    await userEvent.type(canvas.getByLabelText("What to draw"), "a pets table{Enter}");
    await expect(await canvas.findByText(/You're only looking, so nothing was sent/)).toBeVisible();
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("tab", { name: "Palette" }));
    await expect(canvas.getByRole("form", { name: /^Add a table/ })).toBeVisible();
  },
};

/** A TA or an instructor talks with the interviewer in a chat of their own, and has nothing to turn in. */
export const LookingWithTheInterviewer: Story = {
  args: { ...WithTheInterviewer.args, mode: "look", toClaude: true },
  decorators: WithTheInterviewer.decorators,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You can't read a fellow's chat/)).toBeVisible();
    await expect(canvas.getByText(/neither is anything you try in the answer/)).toBeVisible();
    for (const name of [/^I'm stuck/, /^I'm done/, /^Turn it in/]) await expect(canvas.queryByRole("button", { name })).toBeNull();
    await userEvent.type(canvas.getByLabelText("Your message"), "What if the list is empty?");
    await expect(canvas.getByRole("button", { name: "Send" })).toBeEnabled();
  },
};

const NOT_ASKED = { hints: [], sent: 0, out: null, common: null, stuck: "closed" as const, done: null, closed: false };
const withCode = {
  questions: [{ type: "code" as const, prompt: "Write a function that finds the longest name.", starters: { python: { functionName: "longest_name", code: SAMPLE_STARTER.python } }, params: SAMPLE_TESTS.params, tests: SAMPLE_TESTS.tests }],
  replies: { "1": { language: "python" as const, code: { python: "def longest_name(names):\n    return max(names, key=len)" } } },
  results: null,
  testsFolded: false,
};

/** Interview questions that are turned in. Two follow-up questions, one after the other, and then it's over. */
export const FollowUpQuestions: Story = {
  parameters: { about: "Once a set of questions is turned in, two follow-up questions about the code in it. The replies are written already." },
  args: { itemId: "follow", hints: null, questions: withCode, followUps: NOT_ASKED, toClaude: true, turnIn: { turnedIn: "Thursday, February 4 at 8:12 PM", due: "Friday, February 5 at 3:00 PM", pastDue: false, tick: false, excuse: null } },
  beforeEach: () => {
    localStorage.removeItem(chatKey("me", "follow"));
    const reply = (position: number, kind: string, theirs: string, text: string, done: string) => ({ status: 200, data: { interview: { ...NOT_ASKED, done }, said: [{ position, kind, text: theirs, tier: null }, { position: position + 1, kind: "CLOSING", text, tier: null }] } });
    post.mockResolvedValueOnce(reply(1, "DONE", "I'm done.", "What does yours do with ten thousand names?", "answer"));
    post.mockResolvedValueOnce(reply(3, "MESSAGE", "It looks at each one once.", "And with an empty list?", "answer"));
    post.mockResolvedValueOnce(reply(5, "MESSAGE", "It stops with an error.", "Thanks for talking it through.", "finished"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/It isn't graded, and the platform doesn't show this chat to CTP staff/)).toBeVisible();
    await expect(canvas.getByText(/go to Claude the way you wrote them. Your account isn't sent/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Ask me" }));
    await expect(await canvas.findByText("What does yours do with ten thousand names?")).toBeVisible();
    await userEvent.type(canvas.getByLabelText("Your answer to the interviewer"), "It looks at each one once.{Enter}");
    await expect(await canvas.findByText("And with an empty list?")).toBeVisible();
    await userEvent.type(canvas.getByLabelText("Your answer to the interviewer"), "It stops with an error.{Enter}");
    await expect(await canvas.findByText("That's both questions.")).toBeVisible();
    await expect(canvas.queryByLabelText("Your answer to the interviewer")).toBeNull();
    await expect(post).toHaveBeenCalledWith("/api/homework/items/follow/chat", expect.objectContaining({ action: "done", toClaude: true }));
  },
};

/** Before it's turned in there's only a line about them. */
export const FollowUpsLater: Story = {
  args: { hints: null, questions: withCode, followUps: { ...NOT_ASKED, done: "empty" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Once you turn this in, the interviewer asks you two follow-up questions/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ask me" })).toBeNull();
  },
};

/** They cleared the chat, or opened the page in another browser. There's no question to answer, so there's no box. */
export const FollowUpsWithoutTheQuestion: Story = {
  tags: ["!design-system"],
  args: { ...FollowUpQuestions.args, itemId: "cleared", followUps: { ...NOT_ASKED, done: "answer" } },
  beforeEach: () => localStorage.removeItem(chatKey("me", "cleared")),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/The question that waits for your answer isn't in this browser/)).toBeVisible();
    await expect(canvas.queryByLabelText("Your answer to the interviewer")).toBeNull();
  },
};

/** On a phone Enter starts a new line, and only the button sends. */
export const FollowUpsOnAPhone: Story = {
  tags: ["!design-system"],
  args: FollowUpQuestions.args,
  beforeEach: [FollowUpQuestions.beforeEach!, touchFirst].flat(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ask me" }));
    const box = await canvas.findByLabelText("Your answer to the interviewer");
    await userEvent.type(box, "It looks at each one{Enter}once.");
    await expect(post).toHaveBeenCalledTimes(1);
    await expect(box).toHaveAccessibleDescription(/The Send button sends\.$/);
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(post).toHaveBeenLastCalledWith(expect.stringMatching(/\/chat$/), expect.objectContaining({ text: "It looks at each one\nonce." })));
  },
};

/** The messages of the day ran out while they wrote an answer. They can still copy it. */
export const FollowUpsNotSent: Story = {
  tags: ["!design-system"],
  args: { ...FollowUpQuestions.args, itemId: "unsent" },
  beforeEach: () => {
    localStorage.removeItem(chatKey("me", "unsent"));
    post.mockResolvedValueOnce({ status: 200, data: { interview: { ...NOT_ASKED, done: "answer" }, said: [{ position: 1, kind: "DONE", text: "I'm done.", tier: null }, { position: 2, kind: "CLOSING", text: "What does yours do with ten thousand names?", tier: null }] } });
    post.mockResolvedValueOnce({ status: 409, data: { interview: { ...NOT_ASKED, out: "day-limit", done: null }, message: "That's all the messages for today." } });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Ask me" }));
    await userEvent.type(await canvas.findByLabelText("Your answer to the interviewer"), "It looks at each one once.{Enter}");
    await expect(await canvas.findByText("You wrote this, and it wasn't sent:")).toBeVisible();
    await expect(canvas.getByText("It looks at each one once.")).toBeVisible();
  },
};

/** On a shared computer, clearing the chat also takes the answer that wasn't sent. */
export const FollowUpsClearedWithAnAnswer: Story = {
  tags: ["!design-system"],
  args: { ...FollowUpQuestions.args, itemId: "unsent" },
  beforeEach: FollowUpsNotSent.beforeEach,
  play: async (context) => {
    await FollowUpsNotSent.play!(context);
    const canvas = within(context.canvasElement);
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Clear this chat" }));
    await userEvent.click(await page.findByRole("button", { name: "Clear it" }));
    await waitFor(() => expect(canvas.queryByText("It looks at each one once.")).toBeNull());
    await expect(canvas.queryByText("You wrote this, and it wasn't sent:")).toBeNull();
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
  },
};

/** With AI out, both are written and come at once. */
export const FollowUpsWritten: Story = {
  args: { ...FollowUpQuestions.args, itemId: "written", followUps: { ...NOT_ASKED, out: "off", common: [] } },
  beforeEach: () => {
    localStorage.removeItem(chatKey("me", "written"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/The interviewer is out right now/)).toBeVisible();
    await expect(canvas.queryByText(/go to Claude/)).toBeNull();
  },
};

const quizQuestions = { questions: [{ type: "choice" as const, prompt: "Can two people have the same id?", options: ["Yes", "No"], several: false }], replies: {}, results: null, testsFolded: false };

/** Each answer saves by itself, and the page says how many there are. */
export const AQuiz: Story = {
  args: { questions: quizQuestions, turnIn: { turnedIn: null, due: null, pastDue: false, tick: false, excuse: null, quiz: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("0 of 1 answered.")).toBeVisible();
    await userEvent.click(canvas.getByLabelText("No"));
    await expect(canvas.getByText("All of them have an answer.")).toBeVisible();
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ replies: { "1": { picked: [1] } } })), { timeout: 5_000 });
  },
};

/** What has no answer yet is beside Turn it in, which still works. */
export const QuestionsLeftOpen: Story = {
  parameters: { about: "Three questions, and one has an answer. The others are named beside Turn it in. You can turn it in anyway." },
  args: { hints: null, updatedAt: "2027-02-01T12:00:00.000Z", questions: { ...quizQuestions, questions: [quizQuestions.questions[0]!, { ...quizQuestions.questions[0]!, prompt: "Can one person have two?" }, withCode.questions[0]!], replies: { "1": { picked: [1] } } } },
  play: async ({ canvasElement }) => {
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-01T12:00:01.000Z" } });
    const canvas = within(canvasElement);
    const turnIn = canvas.getByRole("button", { name: "Turn it in" });
    await expect(canvas.getByText("No answer yet: 2, 3")).toBeVisible();
    await expect(turnIn).toHaveAccessibleDescription("No answer yet: 2, 3");
    await userEvent.click(within(canvas.getByRole("radiogroup", { name: "Question 2" })).getByLabelText("No"));
    await expect(canvas.getByText("No answer yet: 3")).toBeVisible();
    await userEvent.click(turnIn);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/homework/items/sample/submit", expect.anything()));
  },
};

/** The right answers wait for a click, because a TA may be sharing their screen. */
export const AQuizForATa: Story = {
  args: { mode: "look", questions: { ...quizQuestions, staffKey: [{ right: [1], solution: null, why: "An id is for one person." }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText("Right answer")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Show the right answers" }));
    await expect(canvas.getByText("Right answer")).toBeVisible();
  },
};
