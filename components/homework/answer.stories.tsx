import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { chatKey } from "@/lib/homework/kept-chat";
import { Answer, type AnswerProps } from "@/components/homework/answer";
import type { Send } from "@/lib/homework/draft-saver";
import { MAX_TURNS_CHARS, NO_CLAIMS, type Claim, type Claims } from "@/lib/homework/entry";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "@/lib/runner/sample";

const send = fn<Send>();
const post = fn<NonNullable<AnswerProps["post"]>>();
const makeRunner = () => ({ warm: () => {}, dispose: () => {}, run: () => ({ ended: new Promise<never>(() => {}), stop: () => {} }) });

const meta = {
  title: "Homework/Answer",
  component: Answer,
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
        <Answer {...args} mode={mode} />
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
    await userEvent.click(canvas.getByRole("button", { name: "Turn in" }));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("nothing of yours"));
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-02-01T12:00:01.000Z" } });
    await userEvent.type(canvas.getByLabelText("Your answer"), "Done.");
    await userEvent.click(canvas.getByRole("button", { name: "Turn in" }));
    await waitFor(() => expect(canvas.queryByRole("alert")).toBeNull());
    await expect(post).toHaveBeenLastCalledWith("/api/homework/items/sample/submit", expect.objectContaining({ expectedUpdatedAt: "2027-02-01T12:00:00.000Z", versionId: "sample-1", openedBy: "me", lateIsFine: false }));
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
    await userEvent.click(canvas.getByRole("button", { name: "Turn in" }));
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
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Turn in" }));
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

const pastDue = { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false };
const reason = "I was away for a family thing.";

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
    await userEvent.click(canvas.getByRole("button", { name: "Turn in" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Turn this in?" });
    await expect(within(dialog).getByText("You can't change it after this.")).toBeInTheDocument();
  },
};
export const NotApproved: Story = {
  args: { turnIn: { ...pastDue, excuse: { status: "DECLINED", reason } } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/wasn't approved/)).toBeVisible();
    await expect(within(canvasElement).getByRole("button", { name: "Ask again" })).toBeEnabled();
    await expect(within(canvasElement).getByRole("button", { name: "Take back my request" })).toBeEnabled();
    await expect(within(canvasElement).getByRole("button", { name: "Turn in" })).toBeEnabled();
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
const helpers = [{ name: "Priya Shah", section: "Friday" }, { name: "Sam Ortiz", section: "Friday" }, { name: "Samira Rivera", section: "Tuesday" }, { name: "Theo Park", section: "Tuesday" }];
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
    const people = [{ who: "Samira Rivera", helpedWith: "my pull request", now: "I write smaller ones" }, { who: "Nora, a mentor", helpedWith: "my demo", now: "it's shorter" }];
    const claims = { agents: claim(""), execution: claim("I found a bug before it went out.", "https://example.com/pull/7"), ownership: claim(""), collaboration: claim("I paired twice."), kudos: { noOne: false, people } };
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims })), { timeout: 3_000 });
    await expect(canvas.getByRole("link", { name: "https://example.com/issues/12" })).toHaveAttribute("rel", "noopener noreferrer");
  },
};

/** Agents takes pasted turns, not a link, and hides a key at once. */
export const WeeklyEntryAgentTurns: Story = {
  args: { hints: null, entry: { ...entry, before: [{ submissionId: "e2", week: 1, claims: { ...before, agents: { text: "I asked for a test first.", link: "", turns: "You: Write the test first.\n\nAgent: Here it is, and it fails." } } }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const agents = within(canvas.getByRole("group", { name: "Agents" }));
    await expect(agents.queryByLabelText("A link that shows it")).toBeNull();
    const turns = agents.getByLabelText("A few turns from your agent log");
    await userEvent.click(turns);
    await userEvent.paste("You: Why did it fail?\nAgent: The password: hunter2 was wrong.");
    await expect(turns).toHaveValue("You: Why did it fail?\nAgent: The password: [hidden] was wrong.");
    await userEvent.type(turns, " token: abc");
    await userEvent.tab();
    const hidden = "You: Why did it fail?\nAgent: The password: [hidden] was wrong. token: [hidden]";
    await expect(turns).toHaveValue(hidden);
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...NO_CLAIMS, agents: { text: "", link: "", turns: hidden } } })), { timeout: 3_000 });
    await expect(canvas.getByText(/Agent: Here it is, and it fails/)).toBeVisible();
  },
};

/** The help with picking turns is in Agents, right above the box it fills. */
export const WeeklyEntryPickTurns: Story = {
  args: { hints: null, toClaude: true, entry: { claims: NO_CLAIMS, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const picked = "Agent: Done, and I changed the whole page.\n\nYou: No, only touch the search file.";
    post.mockResolvedValue({ status: 200, data: { advice: { moments: [{ turns: picked, why: "You kept the change small." }], advice: "Say which files it may touch first.", written: false } } });
    const canvas = within(canvasElement);
    const agents = within(canvas.getByRole("group", { name: "Agents" }));
    await userEvent.click(agents.getByRole("button", { name: "Find good turns with AI" }));
    const top = (element: HTMLElement) => element.getBoundingClientRect().top;
    const turns = agents.getByLabelText("A few turns from your agent log");
    await expect(top(agents.getByLabelText("The whole session"))).toBeLessThan(top(agents.getByText("A few turns from your agent log")));
    await expect(top(agents.getByText("A few turns from your agent log"))).toBeLessThan(top(turns));
    await userEvent.click(agents.getByLabelText("The whole session"));
    await userEvent.paste(`You: ${"Add a search box to the list of parts. ".repeat(6)}\n\n${picked}`);
    await userEvent.click(agents.getByRole("button", { name: "Look it over" }));
    await userEvent.click(await agents.findByRole("button", { name: "Send it and get suggestions" }));
    const addTo = within(await agents.findByRole("group", { name: "Add to your entry" }));
    await userEvent.click(addTo.getByRole("button", { name: "Agents" }));
    await expect(turns).toHaveValue(picked);
    await expect(agents.getByText("Added to Agents.")).toBeVisible();
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...NO_CLAIMS, agents: { text: "", link: "", turns: picked } } })), { timeout: 3_000 });
  },
};

/** A link from before there was a box for turns. Hiding would break it, because its id looks like a key. */
export const WeeklyEntryWithAnOldLink: Story = {
  args: { hints: null, entry: { claims: { ...before, agents: claim("I asked for a check.", OLD_LINK) }, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const agents = within(within(canvasElement).getByRole("group", { name: "Agents" }));
    const turns = agents.getByLabelText("A few turns from your agent log");
    await userEvent.click(turns);
    await userEvent.tab();
    await expect(turns).toHaveValue("");
    await expect(agents.getByRole("link", { name: OLD_LINK })).toBeVisible();
    await userEvent.type(turns, "You: Why?");
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...before, agents: { text: "I asked for a check.", link: OLD_LINK, turns: "You: Why?" } } })), { timeout: 3_000 });
    await userEvent.click(agents.getByRole("button", { name: "Remove the link" }));
    await expect(agents.queryByRole("link", { name: OLD_LINK })).toBeNull();
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...before, agents: { text: "I asked for a check.", link: "", turns: "You: Why?" } } })), { timeout: 3_000 });
  },
};

/** A full box takes no more letters, and what was at the end stays. */
export const WeeklyEntryFullOfTurns: Story = {
  args: { hints: null, entry: { claims: { ...before, agents: { text: "I asked again.", link: "", turns: `${"a ".repeat(MAX_TURNS_CHARS / 2 - 2)}end.` } }, helpers, before: [] } },
  play: async ({ canvasElement }) => {
    const turns = within(canvasElement).getByLabelText<HTMLTextAreaElement>("A few turns from your agent log");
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
    await expect(agents.getByLabelText("A few turns from your agent log")).toHaveAttribute("readonly");
    await expect(agents.queryByRole("button", { name: /Find good turns with AI|What to look for/ })).toBeNull();
  },
};

/** A small task: the work is in a repo, and only its link is turned in. */
export const RepoLink: Story = {
  args: { hints: null, repo: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByLabelText("Link to your repo");
    await userEvent.type(link, "github.com/maya/notes");
    await expect(link).toHaveAccessibleDescription(/isn't a whole web address yet/);
    await userEvent.clear(link);
    await userEvent.type(link, "https://github.com/example/notes");
    await expect(link).toHaveAccessibleDescription(/Check that your TA can open it/);
    await waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ body: "https://github.com/example/notes" })), { timeout: 4000 });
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
    const [chat, turnIn] = [log, canvas.getByRole("button", { name: "Turn in" })].map((part) => part.getBoundingClientRect());
    if (window.innerWidth >= 1024) await expect(chat!.right).toBeLessThan(turnIn!.left);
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
      if ((body as { text?: string }).text === "Is this enough?") await waitFor(() => expect(within(document.body).queryByRole("tab", { name: "Diagram 1: Books (Tables)" })).toBeNull());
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
    const second = canvas.getByRole("tab", { name: "Diagram 2: Loans (Tables)" });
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
    await userEvent.click(canvas.getByRole("tab", { name: "Diagram 1: Books (Tables)" }));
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
    await waitFor(() => expect(canvas.getByRole("tab", { name: "Diagram 2: Loans (Tables)" })).toHaveAttribute("aria-selected", "true"));
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await waitFor(() => expect(within(canvas.getByRole("group", { name: /^Diagram 2/ })).getByText("books")).toBeInTheDocument());

    // Without the first one, the change is still about the same drawing.
    await userEvent.click(canvas.getByRole("tab", { name: "Diagram 1: Books (Tables)" }));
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
    for (const name of [/^I'm stuck/, /^I'm done/, /^Turn in/]) await expect(canvas.queryByRole("button", { name })).toBeNull();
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
    await expect(canvas.getByText(/It isn't graded, and the platform shares nothing you say here with CTP staff/)).toBeVisible();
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
