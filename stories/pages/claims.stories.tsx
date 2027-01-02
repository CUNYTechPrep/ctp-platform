import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { ClaimView } from "../../app/me/advancement/claims/[id]/[part]/claim-view";
import { PageHeader } from "../../components/ctp/page-header";
import { Answer, type AnswerProps } from "../../components/homework/answer";
import { Toaster } from "../../components/ui/sonner";
import { SendClaim, type SendClaimProps } from "../../components/homework/send-claim";
import { claimHistory } from "../../lib/badges/claim-history";
import { NO_FEEDBACK, type Feedback, type Round } from "../../lib/badges/evidence";
import type { Send } from "../../lib/homework/draft-saver";
import type { Claims } from "../../lib/homework/entry";
import { chatKey } from "../../lib/homework/kept-chat";
import { workKey, writeWork } from "../../lib/homework/kept-work";

const WHO = "claims-example";
const claims: Claims = {
  agents: { text: "I gave the agent the campus hours as a table and asked for one function. It guessed the time zone, so I wrote that into the spec.", link: "", picked: [{ from: "session", turns: [{ who: "You", text: "Which time zone is this in?" }, { who: "Agent", text: "I assumed UTC." }] }] },
  execution: { text: "Search by campus ships with a test for a campus that has no rooms.", link: "https://example.com/quiet-rooms/pull/12" },
  ownership: { text: "I split the quiet hours filter into two issues and shipped the first one.", link: "https://example.com/quiet-rooms/issues/3" },
  collaboration: { text: "I reviewed Ben's pull request.", link: "https://example.com/quiet-rooms/pull/14" },
  kudos: { noOne: false, people: [{ who: "Ana", helpedWith: "the midnight test", now: "I write the test first" }] },
};
const better = { text: "I reviewed Ben's pull request. I caught that rooms closing at midnight showed as open. Ben fixed it before we merged.", link: "https://example.com/quiet-rooms/pull/14#discussion_r7" };
const said = (more: Partial<Feedback>): Feedback => ({ accepted: false, notYet: false, level: null, note: "", at: "2027-03-08T15:00:00.000Z", changed: false, ...more });
const NOTE = "What did your review change? Link the comment.";
const feedback = {
  ...NO_FEEDBACK,
  agents: { words: "a", feedback: said({ accepted: true, level: 3, note: "Clear spec, and you caught the guess." }) },
  execution: { words: "e", feedback: said({ accepted: true, level: 3, note: "Good edge case." }) },
  collaboration: { words: "c", feedback: said({ notYet: true, note: NOTE }) },
};
const submittedAt = "2027-03-05T02:12:00.000Z";

const save = fn<Send>();
const post = fn<NonNullable<AnswerProps["post"]>>();
const entry = (more: Partial<AnswerProps> = {}): AnswerProps => ({
  title: "Weekly entry",
  itemId: "entry-4",
  versionId: "v1",
  userId: WHO,
  updatedAt: submittedAt,
  mode: "closed",
  code: null,
  drawing: null,
  body: "",
  maxLength: 50_000,
  entry: { claims, before: [], helpers: [{ name: "Ana Lima", section: "Friday" }], turnedIn: { submissionId: "s4", week: 4, claims, feedback, closed: [], claimPage: "/homework/week/4/weekly-entry/claim" } },
  interview: null,
  hints: null,
  toClaude: false,
  turnIn: { turnedIn: "Thursday, March 4 at 9:12 PM", due: "Friday, March 5 at 3:00 PM", pastDue: true, tick: false, excuse: null, entry: 4 },
  send: save,
  post,
  ...more,
});
const clearKept = () => Object.keys(localStorage).filter((key) => key.includes(WHO)).forEach((key) => localStorage.removeItem(key));

const meta = {
  title: "Pages/A claim, again",
  beforeEach: () => {
    save.mockReset();
    save.mockResolvedValue({ updatedAt: "2027-03-05T03:00:00.000Z" });
    post.mockReset();
    clearKept();
    return clearKept;
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The week is over, and one part got "not yet". That's first, and the only one that can change. */
export const EntryWithNotYet: Story = {
  render: () => <Answer {...entry()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Turned in Thursday, March 4/)).toHaveTextContent("Week 4 is over, so only a part with “Not yet” can still change.");
    const parts = canvas.getAllByRole("region").map((part) => part.getAttribute("aria-label"));
    await expect(parts).toEqual(["Collaboration", "Agents", "Execution", "Ownership", "Who helped"]);
    const open = within(canvas.getByRole("region", { name: "Collaboration" }));
    await expect(open.getByText("Not yet")).toBeVisible();
    await expect(open.getByText(NOTE)).toBeVisible();
    await expect(open.getByRole("link", { name: "Change it and send it again in Collaboration" })).toHaveAttribute("href", "/homework/week/4/weekly-entry/claim/collaboration");
    await expect(open.getByRole("link", { name: "Every version and answer of Collaboration, Week 4" })).toHaveAttribute("href", "/me/advancement/claims/s4/collaboration");
    await expect(within(canvas.getByRole("region", { name: "Agents" })).getByText("Accepted as evidence for FE3")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Ownership" })).getByText("Nobody has read this part yet.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^Change it/ })).toBeNull();
    // The turns are folded, and all there.
    await userEvent.click(canvas.getByText("A few turns from a coding session"));
    await expect(canvas.getByText("I assumed UTC.")).toBeVisible();
  },
};

/** They moved up after a "not yet". That claim was for the level they have now. */
export const EntryAfterMovingUp: Story = {
  render: () => <Answer {...entry({ entry: { ...entry().entry!, turnedIn: { ...entry().entry!.turnedIn!, closed: ["collaboration"] } } })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const part = within(canvas.getByRole("region", { name: "Collaboration" }));
    await expect(part.getByText(NOTE)).toBeVisible();
    await expect(part.getByText(/^You moved up after this answer, so this claim is closed\./)).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /^Change it and send it again/ })).toBeNull();
  },
};

/** The semester is over. The note is there to read, and nobody would answer a new version. */
export const EntryAfterTheSemester: Story = {
  render: () => <Answer {...entry({ entry: { ...entry().entry!, turnedIn: { ...entry().entry!.turnedIn!, ended: true } } })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("region", { name: "Collaboration" })).getByText("The semester is over, so this claim is closed.")).toBeVisible();
    await expect(canvas.getByText(/^Turned in Thursday, March 4/)).not.toHaveTextContent("can still change");
    await expect(canvas.queryByRole("link", { name: /^Change it and send it again/ })).toBeNull();
  },
};

/** What's on the page isn't what was accepted, for example because this browser kept a change that wasn't saved. */
export const EntryWithUnsavedWords: Story = {
  render: () => <Answer {...entry({ mode: "work", entry: { ...entry().entry!, claims: { ...claims, execution: { ...claims.execution, text: "I rewrote all of it." } } }, turnIn: { ...entry().turnIn, pastDue: false } })} />,
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("region", { name: "Execution" }));
    await expect(part.getByText("I rewrote all of it.")).toBeVisible();
    await expect(part.queryByText(/^Accepted as evidence/)).toBeNull();
    await expect(part.getByText(/waiting for another look/)).toBeVisible();
  },
};

/** Before the entry is due, each part can change. One that's accepted asks first. */
export const EntryBeforeItsDue: Story = {
  render: () => <Answer {...entry({ mode: "work", turnIn: { ...entry().turnIn, turnedIn: "Wednesday, March 3 at 9:12 PM", pastDue: false } })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(document.body);
    await expect(canvas.getByText(/You can keep changing it until Friday, March 5 at 3:00 PM/)).toBeVisible();
    await expect(canvas.queryByText(/it's never late/)).toBeNull();
    // Nobody read this one, so there's nothing to lose.
    await userEvent.click(canvas.getByRole("button", { name: "Change it in Ownership" }));
    await expect(within(canvas.getByRole("group", { name: "Ownership" })).getByLabelText("What you did, and why it's strong")).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Change it in Execution" }));
    const asks = within(await page.findByRole("dialog", { name: "Change a claim that was accepted?" }));
    await waitFor(() => expect(asks.getByText(/Your level doesn't change either way/)).toBeVisible());
    await userEvent.click(asks.getByRole("button", { name: "Keep it as it is" }));
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    await expect(canvas.queryByRole("group", { name: "Execution" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Change it in Execution" }));
    await userEvent.click(within(await page.findByRole("dialog")).getByRole("button", { name: "Change it" }));
    const box = within(await canvas.findByRole("group", { name: "Execution" })).getByLabelText("What you did, and why it's strong");
    await waitFor(() => expect(box).toHaveFocus());
    await expect(canvas.getAllByText(/^Accepted as evidence/)).toHaveLength(2);
    await userEvent.type(box, " And one for a holiday.");
    // From then on it waits for another look.
    await expect(canvas.getAllByText(/^Accepted as evidence/)).toHaveLength(1);
    await expect(within(canvas.getByRole("region", { name: "Execution" })).getByText(/waiting for another look/)).toBeVisible();
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ claims: { ...claims, execution: { ...claims.execution, text: `${claims.execution.text} And one for a holiday.` } } })), { timeout: 3_000 });
  },
};

/** What they can pick from counts only what still goes somewhere: a link in the other parts, and a chat in Agents. */
export const EntryCountsWhatFits: Story = {
  beforeEach: () => {
    clearKept();
    localStorage.setItem(chatKey(WHO, "sample-rooms"), JSON.stringify([{ position: 1, kind: "MESSAGE", tier: null, text: "Does midnight belong to the day before?" }]));
    return clearKept;
  },
  render: () => (
    <Answer
      {...entry({
        mode: "work",
        entry: {
          ...entry().entry!,
          turnedIn: { ...entry().entry!.turnedIn!, feedback: NO_FEEDBACK },
          work: {
            level: 2,
            week: 4,
            items: [{ itemId: "sample-rooms", week: 4, href: "/homework/week/4/quiet-rooms", title: "Quiet rooms", kind: "CODE", state: "turned-in", submissionId: "s5" }],
            homework: [{ itemId: "sample-rooms", week: 4, title: "Quiet rooms", href: "/homework/week/4/quiet-rooms", type: "tables" }],
            activity: { sprint: 1, roles: [], standups: [], gitHub: null, without: [] },
          },
        },
        turnIn: { ...entry().turnIn, pastDue: false },
      })}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Change it in Collaboration" }));
    await expect(await canvas.findByText("Pick from your work this week (1 to use)")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Change it in Agents" }));
    await expect(await canvas.findByText("Pick from your work this week (2 to use)")).toBeInTheDocument();
  },
};

const sending: SendClaimProps = { itemId: "entry-4", userId: WHO, part: "collaboration", claims, state: feedback.collaboration, answered: { claim: claims.collaboration, at: submittedAt, first: true }, level: 2, work: null, toClaude: false, back: "/homework/week/4/weekly-entry", post };

const tab = (name: string) => `${workKey(WHO, "entry-4/collaboration")}:${name}`;
const typed = (text: string, at: string) => writeWork({ patch: { claims: { ...claims, collaboration: { text, link: "" } } }, expectedUpdatedAt: null, name: "example", tries: 0, sent: false, at });

/** One claim with the note on it, to change and send again. It's kept in the browser until they send it. */
export const ChangeAndSendAgain: Story = {
  render: () => (
    <div>
      <PageHeader back={{ href: sending.back, text: "Weekly entry, Week 4" }} title="Change your Collaboration claim" description="Week 4 is over, and only a claim with “Not yet” can still change." />
      <SendClaim {...sending} />
      <Toaster />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(NOTE)).toBeVisible();
    const first = within(canvas.getByRole("region", { name: "What you sent the first time" }));
    await expect(first.getByText("Thursday, March 4")).toBeVisible();
    await expect(first.getByText("I reviewed Ben's pull request.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Not now" })).toHaveAttribute("href", sending.back);

    post.mockImplementationOnce(async () => {
      // An answer takes a moment, and the form can't keep the keyboard that long.
      await new Promise((done) => setTimeout(done, 200));
      return { status: 422, data: { message: "Nothing changed yet. Read the note, change your claim and send it again." } };
    });
    await userEvent.click(canvas.getByRole("button", { name: "Send it again" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Nothing changed yet.");
    // The button let go of the keyboard while it was sending.
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveFocus());
    const text = canvas.getByLabelText("What you did, and why it's strong");
    await userEvent.clear(text);
    await userEvent.type(text, better.text);
    await expect(canvas.queryByRole("alert")).toBeNull();
    const link = canvas.getByLabelText("A link that shows it");
    await userEvent.clear(link);
    await userEvent.type(link, better.link);
    await expect(Object.keys(localStorage).some((key) => key.includes(`${WHO}:entry-4/collaboration`))).toBe(true);

    post.mockResolvedValueOnce({ status: 200, data: { updatedAt: "2027-03-09T15:00:00.000Z" } });
    await userEvent.click(canvas.getByRole("button", { name: "Send it again" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith(sending.back));
    await expect(post).toHaveBeenLastCalledWith("/api/homework/items/entry-4/claim", { openedBy: WHO, part: "collaboration", claim: better, seen: { words: "c", at: "2027-03-08T15:00:00.000Z" } });
    // The message fades in.
    await waitFor(() => expect(within(document.body).getByText("Sent again")).toBeVisible());
    // It's on the platform now, so this browser doesn't need it.
    await expect(Object.keys(localStorage).filter((key) => key.includes(WHO))).toEqual([]);
  },
};

/** Another tab has the same claim open. Sending this one leaves what they typed there, and nothing older than a month comes back. */
export const SendsFromOneOfTwoTabs: Story = {
  render: () => <SendClaim {...sending} />,
  beforeEach: () => {
    localStorage.setItem(tab("old"), typed("From last semester.", "2020-03-01T15:00:00.000Z"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = canvas.getByLabelText("What you did, and why it's strong");
    await expect(text).toHaveValue(claims.collaboration.text);
    await expect(localStorage.getItem(tab("old"))).toBeNull();
    await userEvent.type(text, " And it was fixed.");
    localStorage.setItem(tab("other"), typed("Something else, from the other tab.", new Date().toISOString()));
    post.mockResolvedValueOnce({ status: 200, data: { updatedAt: "2027-03-09T15:00:00.000Z" } });
    await userEvent.click(canvas.getByRole("button", { name: "Send it again" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith(sending.back));
    await expect(Object.keys(localStorage).filter((key) => key.includes(WHO))).toEqual([tab("other")]);
  },
};

/** The first try didn't arrive, and the second one does. What the page said about the first goes away when they send again. */
export const SendsAfterAnError: Story = {
  render: () => <SendClaim {...sending} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("What you did, and why it's strong"), " And it was fixed.");
    post.mockResolvedValueOnce(null);
    await userEvent.click(canvas.getByRole("button", { name: "Send it again" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The platform can't be reached right now.");
    post.mockResolvedValueOnce({ status: 200, data: { updatedAt: "2027-03-09T15:00:00.000Z" } });
    await userEvent.click(canvas.getByRole("button", { name: "Send it again" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith(sending.back));
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** The part about agents has their chats next to it. */
export const ChangeAgents: Story = {
  render: () => <SendClaim {...sending} part="agents" state={{ words: "a", feedback: said({ notYet: true, note: "Show what you asked next." }) }} answered={{ claim: claims.agents, at: null, first: false }} work={{ level: 2, week: 4, items: [], homework: [], activity: { sprint: 1, roles: [], standups: [], gitHub: null, without: [] } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Add a coding session" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "What you sent before that note" })).toBeVisible();
    await userEvent.click(within(canvas.getByRole("group", { name: "Agents" })).getByRole("button", { name: "Take it out" }));
    await expect(within(canvas.getByRole("group", { name: "Agents" })).queryByText("I assumed UTC.")).toBeNull();
  },
};

const rounds: Round[] = [
  { claim: claims.collaboration, accepted: false, notYet: true, level: null, note: NOTE, at: "2027-03-08T15:00:00.000Z", resentAt: "2027-03-09T15:00:00.000Z" },
  { claim: better, accepted: true, notYet: false, level: 3, note: "You caught a real bug before it merged.", at: "2027-03-10T15:00:00.000Z", resentAt: null },
];
const frame = { pages: [{ url: "/me" as const, title: "Dashboard" }, { url: "/me/advancement" as const, title: "Advancement" }], current: "/me/advancement" as const };
const part = { id: "collaboration" as const, name: "Collaboration" };

/** Every version someone answered and every answer, from the first one to the one that accepted it. */
export const EveryVersion: Story = {
  render: () => <ClaimView frame={frame} part={part} week={4} claims={{ ...claims, collaboration: better }} feedback={said({ accepted: true, level: 3, note: rounds[1]!.note, at: rounds[1]!.at })} steps={claimHistory({ claim: better, rounds, submittedAt })} over change={null} write="/homework/week/6/weekly-entry" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your Collaboration claim, Week 4" })).toBeVisible();
    await expect(canvas.getAllByRole("listitem").map((step) => step.querySelector("h2")?.textContent)).toEqual(["You turned it in", "Not yet", "You sent it again", "Accepted as evidence for FE3"]);
    await expect(canvas.getAllByRole("listitem")[0]).toHaveTextContent("Thu, Mar 4");
    await expect(canvas.getByText(/^Week 4 is over and this claim is accepted, so it can't change anymore/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Write this week's entry" })).toHaveAttribute("href", "/homework/week/6/weekly-entry");
    await expect(canvas.getByText(/^You can see this, and so can the TAs of your section/)).toBeVisible();
  },
};

/** The same page while it's their turn. */
export const EveryVersionStillOpen: Story = {
  render: () => <ClaimView frame={frame} part={part} week={4} claims={claims} feedback={feedback.collaboration.feedback} steps={claimHistory({ claim: claims.collaboration, rounds: [{ ...rounds[0]!, resentAt: null }], submittedAt })} over change="/homework/week/4/weekly-entry/claim/collaboration" write={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^It isn't accepted yet\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change it and send it again" })).toHaveAttribute("href", "/homework/week/4/weekly-entry/claim/collaboration");
  },
};
