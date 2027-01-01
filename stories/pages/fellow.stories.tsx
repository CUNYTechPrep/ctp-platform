import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { FellowView } from "../../app/fellows/[id]/fellow-view";
import { Toaster } from "../../components/ui/sonner";
import { NO_FILTERS } from "../../lib/badges/filters";
import { NO_FEEDBACK, NO_ROUNDS, type Rounds } from "../../lib/badges/evidence";
import type { FellowToRead } from "../../lib/badges/service";
import type { Claims } from "../../lib/homework/entry";

const SENT_AT = "2027-02-27T15:00:00.000Z";
const post = createFetchStub(() => jsonResponse({ ok: true, sentAt: SENT_AT }));

const first: Claims = {
  agents: { text: "I had the agent explain its plan first, and caught that it would have deleted a test.", link: "", turns: "Me: Tell me which files, and why.\nAgent: I'll remove the slow test.\nMe: Keep it. Make it faster instead." },
  execution: { text: "I finished the list of lost umbrellas, with tests for an empty list.", link: "https://example.com/pulls/12" },
  ownership: { text: "I told my team on Tuesday that the last part would slip.", link: "https://example.com/issues/7" },
  collaboration: { text: "My review found a button that did nothing on a phone.", link: "https://example.com/pulls/15" },
  kudos: { noOne: true, people: [] },
};
const third: Claims = { ...first, agents: { text: "I asked before I built anything, and it changed my plan.", link: "", picked: [{ from: "interview", turns: [{ who: "You", text: "Do two people with the same name count as one?" }, { who: "Interviewer", text: "Good question. They don't." }, { who: "You", text: "Then I'll go by their id.", gap: true }] }] }, execution: { text: "Search works, and I wrote down what I left out.", link: "https://example.com/pulls/21" }, kudos: { noOne: false, people: [{ who: "Omar Reyes", helpedWith: "naming tables", now: "they say what they hold" }] } };

const role = { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV" as const, why: null, going: null, given: false, declined: false, has: false };
const roleResults: FellowToRead["roleResults"] = [
  { ...role, sprint: 2, weeks: [5, 6], role: "TPM", is: "met", checks: [{ goal: "Your team finishes its Week 5 milestone", now: "3 of 3 features done.", is: "done" }, { goal: "Your team finishes its Week 6 milestone", now: "2 of 2 features done.", is: "done" }] },
  { ...role, sprint: 2, weeks: [5, 6], role: "SECURITY", is: "not met", checks: [{ goal: "Code scanning runs on main in the sprint", now: "It ran in this sprint.", is: "done" }, { goal: "Week 5 ends with no open alerts", now: "It ended with 2 open alerts.", is: "missed" }, { goal: "Week 6 ends with no open alerts", now: "It ended with 1 open alert.", is: "missed" }] },
  { ...role, sprint: 1, weeks: [3, 4], role: "DEVOPS", is: "met", given: true, has: true, checks: [{ goal: "Main is green when your Week 3 class starts", now: "It was red.", is: "missed" }, { goal: "Main is green when your Week 4 class starts", now: "It was green.", is: "done" }] },
];

const maya: FellowToRead = {
  toGive: [],
  roleResults,
  id: "maya",
  name: "Maya Okafor",
  githubLogin: "example-maya-okafor",
  roles: ["FELLOW"],
  badges: { level: 1, roles: ["DEVOPS"] },
  cohorts: ["C12"],
  tracks: ["WEB_DEV"],
  mine: true,
  publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
  entries: { of: 3, turnedIn: 2, missing: 1, excused: 1, section: "Friday 3:00 PM", last: 3 },
  weeks: [
    { week: 1, due: new Date("2027-02-05T20:00:00Z"), current: false, homework: { state: "on-time", of: 3, done: 3, late: 0, missing: 0 }, entry: { state: "on-time", of: 1, done: 1, late: 0, missing: 0 } },
    { week: 2, due: new Date("2027-02-12T20:00:00Z"), current: false, homework: { state: "late", of: 3, done: 3, late: 1, missing: 0 }, entry: { state: "missing", of: 1, done: 0, late: 0, missing: 1 } },
    { week: 3, due: new Date("2027-02-19T20:00:00Z"), current: false, homework: { state: "on-time", of: 2, done: 2, late: 0, missing: 0 }, entry: { state: "on-time", of: 1, done: 1, late: 0, missing: 0 } },
    { week: 4, due: new Date("2027-02-26T20:00:00Z"), current: true, homework: { state: "open", of: 3, done: 1, late: 0, missing: 0 }, entry: { state: "excused", of: 0, done: 0, late: 0, missing: 0 } },
  ],
  late: { work: [], weeks: [], given: 0 },
  checkIns: [],
  teamNotes: [],
  notes: [],
  standups: [{ semesterId: "spring", sprint: 1, weeks: [3, 4], notes: [{ week: 3, team: "Night Owls", teamId: "owls", open: true, note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: null }] }],
  unread: [],
  write: { semesterId: "spring", sprint: 1, weeks: [3, 4], draft: "You're at FE1 after Weeks 3 and 4.\n\nStill needed for FE2: Agents, Ownership, and Collaboration.", northStar: null, level: "FE1", levelAt: null },
  toward: { level: 1, next: 2, parts: [{ id: "agents", week: null }, { id: "execution", week: 1 }, { id: "ownership", week: null }, { id: "collaboration", week: null }], without: [], noLevel: [] },
  classes: [{ week: 1, outcome: "here", over: true }, { week: 2, outcome: "excused", over: true }, { week: 3, outcome: "unexcused", over: true }, { week: 4, outcome: null, over: true }],
  gave: [{ sprint: 1, weeks: [3, 4], is: "given" }],
  semesters: [
    {
      semesterId: "spring",
      name: "C12, Spring",
      track: "Web development",
      entries: [
        { submissionId: "e3", week: 3, claims: third, checks: { execution: { theirs: true, state: "merged", reviewed: false, commented: false, isPrivate: true, closes: true }, collaboration: "unknown" }, feedback: { ...NO_FEEDBACK, execution: { words: "w3", feedback: null }, ownership: { words: "w", feedback: { accepted: false, notYet: false, level: null, note: "Say what you'd do sooner next time.", at: "2027-02-20T15:00:00.000Z", changed: true } } }, rounds: { ...NO_ROUNDS, ownership: [{ claim: { text: "We asked for more time.", link: "" }, accepted: false, notYet: false, level: null, note: "Say what you'd do sooner next time.", at: "2027-02-20T15:00:00.000Z", resentAt: null }] } },
        { submissionId: "e1", week: 1, claims: first, feedback: { ...NO_FEEDBACK, execution: { words: "w1", feedback: { accepted: true, notYet: false, level: 2, note: "The empty list test is what makes this strong.", at: "2027-02-08T15:00:00.000Z", changed: false } } } },
      ],
      thanks: [{ submissionId: "o2", from: "Omar Reyes", week: 2, text: "Maya Okafor helped me with reading a failing test, and now I start from the first red line.", seen: false }],
    },
  ],
  previous: null,
  next: { id: "omar", name: "Omar Reyes" },
};

const meta = {
  title: "Pages/Fellow",
  component: FellowView,
  args: { fellow: maya, filters: { ...NO_FILTERS, section: "friday" }, by: "part", now: new Date("2027-02-26T20:00:00Z") },
  parameters: { pathname: "/fellows/maya" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: () => {
    // A toast stays for the next story, and its Undo too.
    toast.dismiss();
    return post.install();
  },
} satisfies Meta<typeof FellowView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All of one part together, the newest week first, so a claim can be read next to the ones before it. */
export const ByPart: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const weeks = within(canvas.getByRole("region", { name: "Execution" })).getAllByText(/^Week \d$/);
    await expect(weeks.map((week) => week.textContent)).toEqual(["Week 3", "Week 1"]);
    await expect(canvas.getByText("2 of 3 turned in, 1 excused.")).toBeVisible();
    const kudos = within(canvas.getByRole("region", { name: "Kudos for helping" }));
    await expect(kudos.getByText("Omar Reyes")).toBeVisible();
    await expect(kudos.getByText("Kudos are one way to show Collaboration for FE4. FE2 and FE3 don't go by them.")).toBeVisible();
    await expect(canvas.queryByRole("rowheader", { name: /^Kudos/ })).toBeNull();
    await expect(kudos.getByText(/doesn't see this one/)).toBeVisible();
    // The filters stay on the way through the list.
    await expect(canvas.getByRole("link", { name: "Next: Omar Reyes" })).toHaveAttribute("href", "/fellows/omar?section=friday&by=part");
    await expect(canvas.getByRole("link", { name: "Fellows" })).toHaveAttribute("href", "/fellows?section=friday&show=all");
  },
};

/** What staff see first: the weeks as counts, and the newest entry with the turns the fellow picked. */
export const StaffView: Story = {
  args: { by: "week" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You're looking at Maya Okafor's page.")).toBeVisible();
    const weeks = within(canvas.getByRole("region", { name: "Week by week" }));
    await expect(weeks.getAllByRole("rowheader")).toHaveLength(3);
    await expect(canvas.getByText(/^Something was late or missing in Week 2/)).toBeVisible();
    await expect(canvas.getByText("1 piece is missing, and 1 came in late.")).toBeVisible();
    await expect(canvas.getByText("From an interviewer chat, picked by Maya Okafor")).toBeVisible();
    await expect(canvas.getByText("[Part of the chat is left out here]")).toBeVisible();
    // The week before is folded away.
    await expect(canvas.getByText("I told my team on Tuesday that the last part would slip.", { selector: "details *" })).not.toBeVisible();
    await userEvent.click(canvas.getByText("Show Week 1"));
    await expect(canvas.getByText("I finished the list of lost umbrellas, with tests for an empty list.")).toBeVisible();
    // Staff can't open the work, so there's no link to it.
    await expect(canvas.queryByRole("link", { name: "See who turned in what" })).toBeNull();
  },
};

/** One button for the next level. It asks first, and nothing is saved before that. */
export const MovesUpALevel: Story = {
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Move to FE2" }));
    await expect(await screen.findByRole("heading", { name: "Give Maya Okafor the FE2 badge?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(post.spy).not.toHaveBeenCalled();

    await userEvent.click(within(canvasElement).getByRole("button", { name: "Move to FE2" }));
    // A level needs a few words about why, also from this button.
    await expect(await screen.findByRole("button", { name: "Give FE2" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "Led two reviews");
    await userEvent.click(screen.getByRole("button", { name: "Give FE2" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(JSON.parse(String((post.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body))).toEqual({ userId: "maya", change: { kind: "LEVEL", from: 1, to: 2 }, note: "Led two reviews" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

const sent = (at = 0) => JSON.parse(String((post.spy.mock.calls as unknown as [string, RequestInit][])[at]![1].body)) as unknown;

/** A link asks before it takes notes away that aren't saved, once for all of them. */
export const LeavingWithNotes: Story = {
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const canvas = within(canvasElement);
    const part = (name: string) => within(canvas.getByRole("group", { name: `Feedback on ${name}, Week 3` }));
    const away = canvas.getByRole("link", { name: "Next: Omar Reyes" });
    const left = fn();
    away.addEventListener("click", (event) => (event.preventDefault(), left()));
    await userEvent.click(part("Execution").getByRole("button", { name: "Write a note" }));
    await userEvent.click(away);
    await expect(ask).not.toHaveBeenCalled();
    await userEvent.type(part("Execution").getByRole("textbox"), "Clear");
    await userEvent.click(part("Agents").getByRole("button", { name: "Write a note" }));
    await userEvent.type(part("Agents").getByRole("textbox"), " Well done.");
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(1);
    await expect(left).toHaveBeenCalledTimes(1);
    ask.mockReturnValue(true);
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(2);
    await expect(left).toHaveBeenCalledTimes(2);
    // Not once they're saved or given up.
    await userEvent.click(part("Execution").getByRole("button", { name: "Save" }));
    await waitFor(() => expect(part("Execution").queryByRole("textbox")).toBeNull());
    await userEvent.click(part("Agents").getByRole("button", { name: "Cancel" }));
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledTimes(2);
    ask.mockRestore();
  },
};

/** One press accepts a part for their next level, and says which words were on the page. */
export const AcceptsEvidence: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Accepted as evidence for FE2")).toBeVisible();
    await expect(canvas.getByText(/^What you accept counts for FE2\./)).toBeVisible();
    await expect(canvas.getByText("Ana Lima wrote this on March 5")).toBeVisible();
    // Only the fellow writes their own version.
    await expect(canvas.queryByRole("link", { name: /your own version/ })).toBeNull();
    // Something to look at, and it blocks nothing: the button is there either way.
    await expect(canvas.getByText("Their own pull request. Merged. It says it closes an issue. Its repo is private, so you may not be able to open it.")).toBeVisible();
    await expect(canvas.getByText(/^We can't check this pull request/)).toBeVisible();
    await expect(canvas.getByText("Changed after the last answer. What's new is underlined.")).toBeVisible();
    await userEvent.click(within(canvas.getByRole("group", { name: "Feedback on Execution, Week 3" })).getByRole("button", { name: "Accept for FE2" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ submissionId: "e3", part: "execution", says: "accepted", note: "", seen: { words: "w3", at: null, goesFor: 2 } });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    // It can still be there on the next fellow's page, so it says who it's about.
    await waitFor(() => expect(within(document.body).getByText("Maya Okafor, Execution, Week 3: accepted for FE2")).toBeVisible());
  },
};

/** "Next" right after a press asks first, because it isn't saved yet. */
export const LeavingWhileItSaves: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    let answer = () => {};
    post.spy.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve(jsonResponse({ ok: true })))));
    const canvas = within(canvasElement);
    const away = canvas.getByRole("link", { name: "Next: Omar Reyes" });
    away.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(within(canvas.getByRole("group", { name: "Feedback on Execution, Week 3" })).getByRole("button", { name: "Accept for FE2" }));
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledWith("Not everything on this page is saved yet. Leave anyway?");
    answer();
    await waitFor(() => expect(within(document.body).getByText("Maya Okafor, Execution, Week 3: accepted for FE2")).toBeVisible());
    await userEvent.click(away);
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
  },
};

/** A review they gave is theirs, also when someone else opened the pull request. Without one, it only says what we have. */
export const LinksAReview: Story = {
  args: { fellow: { ...maya, semesters: maya.semesters.map((one) => ({ ...one, entries: one.entries.map((entry) => ({ ...entry, checks: { collaboration: { theirs: false, reviewed: entry.week === 3, commented: false, state: "merged" as const, isPrivate: false, closes: true } } })) })) } },
  play: async ({ canvasElement }) => {
    const group = (week: number) => within(within(canvasElement).getByRole("group", { name: `Feedback on Collaboration, Week ${week}` }));
    await expect(group(3).getByText("They reviewed this pull request, and someone else opened it. Merged. It says it closes an issue.")).toBeVisible();
    await expect(group(1).getByText(/^Someone else opened this pull request, and we don't have a review of theirs on it\./)).toBeVisible();
  },
};

/** A comment on someone else's pull request isn't a review, and the line says that they commented. */
export const LinksAComment: Story = {
  args: { fellow: { ...maya, semesters: maya.semesters.map((one) => ({ ...one, entries: one.entries.map((entry) => ({ ...entry, checks: { collaboration: { theirs: false, reviewed: false, commented: true, state: "open" as const, isPrivate: false, closes: true } } })) })) } },
  play: async ({ canvasElement }) => {
    const group = within(within(canvasElement).getByRole("group", { name: "Feedback on Collaboration, Week 3" }));
    await expect(group.getByText("They commented on this pull request, and someone else opened it. Not merged yet. It says it closes an issue.")).toBeVisible();
  },
};

/** What was accepted before there were levels can be accepted again, and the last sprint had nothing accepted. That's only a reason to check in. */
export const NeedsALevel: Story = {
  args: { fellow: { ...maya, badges: { level: 2, roles: [] }, toward: { level: 2, next: 3, parts: maya.toward!.parts, without: [[3, 4]], noLevel: [{ id: "execution", week: 1 }] }, semesters: maya.semesters.map((one) => ({ ...one, entries: one.entries.map((entry) => (entry.submissionId === "e1" ? { ...entry, feedback: { ...entry.feedback, execution: { words: "w1", feedback: { ...entry.feedback.execution.feedback!, level: null } } } } : entry)) })) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Nothing was accepted in Weeks 3 and 4.")).toBeVisible();
    await expect(canvas.getByText(/^1 accepted part has no level yet.*Execution in Week 1/)).toBeVisible();
    const part = within(canvas.getByRole("group", { name: "Feedback on Execution, Week 1" }));
    // Accepting it again makes it count, for the level they go for now.
    await expect(part.getByRole("button", { name: "Accept for FE3" })).toBeVisible();
  },
};

/** Until someone read them, nobody knows what the last weeks show, so the page says how much that is. */
export const NotReadYet: Story = {
  args: { fellow: { ...maya, badges: { level: 2, roles: [] }, toward: { level: 2, next: 3, parts: maya.toward!.parts, without: [[3, 4]], noLevel: [] }, unread: [{ id: "agents", week: 3, changed: false }, { id: "execution", week: 3, changed: false }, { id: "agents", week: 4, changed: false }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("3 parts from Weeks 3 and 4 have no feedback yet.")).toBeVisible();
    await expect(canvas.getByText("Nothing was accepted in Weeks 3 and 4.")).toBeVisible();
  },
};

/** Someone who joined in Week 3. What was due before that is excused at once, and they aren't asked about it. */
export const JoinedLate: Story = {
  args: { fellow: { ...maya, late: { work: [{ week: 1, count: 4, refused: 0 }, { week: 2, count: 3, refused: 2 }, { week: 4, count: 2, refused: 0 }], weeks: [2, 3, 4], given: 0 } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "They joined late" }));
    const asks = within(await page.findByRole("dialog", { name: "Excuse Maya Okafor from what was due before they joined?" }));
    await expect(asks.getByRole("button", { name: "Excuse" })).toBeDisabled();
    const week = asks.getByRole("combobox", { name: "They joined in" });
    await expect(within(week).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Pick a week", "Week 2", "Week 3", "Week 4"]);
    await userEvent.selectOptions(week, "Week 3");
    await expect(asks.getByRole("status")).toHaveTextContent("7 pieces from before Week 3 are still open. 2 of them got a no before. This says yes to those too.");
    await userEvent.type(asks.getByRole("textbox"), "Came from the waiting list");
    await userEvent.click(asks.getByRole("button", { name: "Excuse 7 pieces" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ userId: "maya", joined: 3, seen: 7, refused: 2, note: "Came from the waiting list" });
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** Once it's done, the button they pressed is gone, both ways. The keyboard stays there and doesn't start at the top. */
export const ExcusesWithTheKeyboard: Story = {
  tags: ["!design-system"],
  render: function Render(args) {
    const [given, setGiven] = useState(0);
    useEffect(() => {
      routerMock.refresh.mockImplementation(() => setGiven((before) => (before ? 0 : 7)));
      return () => void routerMock.refresh.mockReset();
    }, []);
    return <FellowView {...args} fellow={{ ...args.fellow, late: given ? { work: [], weeks: [], given } : { work: [{ week: 2, count: 7, refused: 0 }], weeks: [3], given } }} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dialog = async () => within(await within(document.body).findByRole("dialog"));
    const group = canvas.getByRole("group", { name: "Work from before they joined" });
    canvas.getByRole("button", { name: "They joined late" }).focus();
    await userEvent.keyboard("{Enter}");
    const asks = await dialog();
    await userEvent.selectOptions(asks.getByRole("combobox", { name: "They joined in" }), "Week 3");
    asks.getByRole("button", { name: "Excuse 7 pieces" }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByText("Excused at once: 7 pieces.")).toBeVisible();
    await waitFor(() => expect(group).toHaveFocus());

    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Take back what was excused at once" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    (await dialog()).getByRole("button", { name: "Take it back" }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByRole("button", { name: "They joined late" })).toBeVisible();
    await waitFor(() => expect(group).toHaveFocus());
  },
};

/** What was excused at once can be taken back. */
export const TakesOldWorkBack: Story = {
  args: { fellow: { ...maya, late: { work: [], weeks: [], given: 7 } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Excused at once: 7 pieces.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "They joined late" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Take back what was excused at once" }));
    await userEvent.click(within(await within(document.body).findByRole("dialog")).getByRole("button", { name: "Take it back" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ userId: "maya", joined: null, seen: 7 });
  },
};

/** The first version comes from what's accepted. The fellow has nothing until it's sent. */
export const WritesTheNote: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "After Sprint 1, Weeks 3 and 4" });
    await expect(box).toHaveValue(maya.write!.draft);
    await expect(canvas.getByText(/sees nothing until you send it/)).toBeVisible();
    await userEvent.clear(box);
    await userEvent.type(box, "Your review was the strongest part.");
    // It can go without one, and nobody makes one up.
    const star = canvas.getByRole("textbox", { name: "Maya Okafor's North Star" });
    await expect(star).toHaveValue("");
    await expect(canvas.getByText(/There's none yet, and you can send the note without it/)).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "FE4 in short" })).getByText("You mentor, and people come to you for input")).toBeVisible();
    await userEvent.type(star, "Run the next planning.");
    await userEvent.click(canvas.getByRole("button", { name: "Send to their page" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ userId: "maya", semesterId: "spring", sprint: 1, text: "Your review was the strongest part.", northStar: "Run the next planning.", seen: null });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    // The page doesn't have it yet, and the box doesn't go back to the first version.
    await expect(box).toHaveValue("Your review was the strongest part.");
    await expect(canvas.getByText(/has this on their page/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Send the change" })).toBeDisabled();
  },
};

/** Sent already, on an instructor's page with a reason to check in. */
export const NoteIsSent: Story = {
  args: { fellow: { ...maya, checkIns: ["They wrote twice in a row that no one helped them."], notes: [{ semesterId: "spring", sprint: 1, weeks: [3, 4], text: "Break the next one into issues.", northStar: null, sentAt: "2027-02-20T15:00:00.000Z" }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Worth a check-in" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Send the change" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Take it back" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ text: "", seen: "2027-02-20T15:00:00.000Z" });
    // The words stay, and Undo sends the same ones again.
    const box = canvas.getByRole("textbox", { name: "After Sprint 1, Weeks 3 and 4" });
    await waitFor(() => expect(canvas.getByRole("button", { name: "Send to their page" })).toBeEnabled());
    await expect(box).toHaveValue("Break the next one into issues.");
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledTimes(2));
    await expect(sent(1)).toMatchObject({ text: "Break the next one into issues.", seen: null });
    await waitFor(() => expect(canvas.getByRole("button", { name: "Send the change" })).toBeDisabled());
  },
  beforeEach: () => {
    post.spy.mockImplementationOnce(async () => jsonResponse({ ok: true, sentAt: null }));
  },
};

/** The one from the last note is there already. Changing only that is a change too. */
export const KeepsTheNorthStar: Story = {
  args: { fellow: { ...maya, write: { ...maya.write!, sprint: 2, weeks: [5, 6], northStar: "Start a review that the whole team uses." }, notes: [{ semesterId: "spring", sprint: 1, weeks: [3, 4], text: "Keep going.", northStar: "Start a review that the whole team uses.", sentAt: "2027-02-20T15:00:00.000Z" }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const star = canvas.getByRole("textbox", { name: "Maya Okafor's North Star" });
    await expect(star).toHaveValue("Start a review that the whole team uses.");
    await expect(canvas.getByText(/This is the one from the last note/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Send to their page" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ sprint: 2, northStar: "Start a review that the whole team uses." });
    await waitFor(() => expect(canvas.getByRole("button", { name: "Send the change" })).toBeDisabled());
    await userEvent.type(star, " Then hand it over.");
    await expect(canvas.getByRole("button", { name: "Send the change" })).toBeEnabled();
  },
};

/** Going back to the first version doesn't lose what they typed. */
export const StartsOver: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "After Sprint 1, Weeks 3 and 4" });
    await userEvent.clear(box);
    await userEvent.type(box, "My own words.");
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(box).toHaveValue(maya.write!.draft);
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await expect(box).toHaveValue("My own words.");
  },
};

/** The level changes while they write. Undo after "Start over" still says so. */
export const StartsOverAfterTheLevel: Story = {
  tags: ["!design-system"],
  render: function Render(args) {
    const [moved, setMoved] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setMoved(true)}>
          The level changes
        </button>
        <FellowView {...args} fellow={moved ? { ...args.fellow, write: { ...args.fellow.write!, level: "FE2" } } : args.fellow} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "After Sprint 1, Weeks 3 and 4" });
    await userEvent.type(box, " Keep going.");
    await userEvent.click(canvas.getByRole("button", { name: "The level changes" }));
    await expect(await canvas.findByText(/is at FE2 now\. That changed after this note was started/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(canvas.queryByText(/is at FE2 now/)).toBeNull();
    // Words that are new now know the new level, and the ones from before don't.
    await userEvent.type(box, " New.");
    await expect(canvas.queryByText(/is at FE2 now/)).toBeNull();
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await expect(box).toHaveValue(`${maya.write!.draft} Keep going.`);
    await expect(canvas.getByText(/is at FE2 now\. That changed after this note was started/)).toBeVisible();
  },
};

/** The page is loaded again without the note that was just sent, because someone took it back. */
export const TakenBackByOthers: Story = {
  tags: ["!design-system"],
  render: function Render(args) {
    const [again, setAgain] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setAgain(true)}>
          Load the page again
        </button>
        <FellowView {...args} fellow={again ? { ...args.fellow, write: { ...args.fellow.write! } } : args.fellow} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Send to their page" }));
    await expect(await canvas.findByText(/has this on their page/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Load the page again" }));
    await expect(await canvas.findByText(/sees nothing until you send it/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Send to their page" })).toBeEnabled();
  },
};

/** Someone else sends one while they write. They see it, and pick, before theirs can go out. */
export const TwoWriteTheNote: Story = {
  args: NoteIsSent.args,
  render: function Render(args) {
    const [theirs, setTheirs] = useState(false);
    const notes = args.fellow.notes.map((note) => (theirs ? { ...note, text: "Show your tests next time.", sentAt: "2027-02-21T15:00:00.000Z" } : note));
    return (
      <>
        <button type="button" onClick={() => setTheirs(true)}>
          Someone else sends one
        </button>
        <FellowView {...args} fellow={{ ...args.fellow, notes }} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "After Sprint 1, Weeks 3 and 4" });
    await userEvent.type(box, " And link the test.");
    await userEvent.click(canvas.getByRole("button", { name: "Someone else sends one" }));
    const alert = within(await canvas.findByRole("alert"));
    await expect(alert.getByText("Show your tests next time.")).toBeVisible();
    await expect(box).toHaveValue("Break the next one into issues. And link the test.");
    await expect(canvas.getByRole("button", { name: "Send the change" })).toBeDisabled();
    // Theirs, and with Undo back to where it was.
    await userEvent.click(alert.getByRole("button", { name: "Use theirs" }));
    await expect(box).toHaveValue("Show your tests next time.");
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await userEvent.click(within(await canvas.findByRole("alert")).getByRole("button", { name: "Keep mine" }));
    await expect(canvas.queryByRole("alert")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Send the change" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ text: "Break the next one into issues. And link the test.", seen: "2027-02-21T15:00:00.000Z" });
  },
};

/** Sent as FE1, and the level changed after. The note doesn't change by itself. */
export const TheLevelChangedSince: Story = {
  args: { fellow: { ...maya, write: { ...maya.write!, level: "FE2", levelAt: "2027-02-27T15:00:00.000Z" }, notes: [{ semesterId: "spring", sprint: 1, weeks: [3, 4], text: "You're at FE1.", northStar: null, sentAt: "2027-02-26T15:00:00.000Z" }] } },
  play: async ({ canvasElement }) => {
    const said = within(canvasElement).getByText(/is at FE2 now\. That changed after this note was written, so check what it says\.$/);
    await expect(said).toBeVisible();
  },
};

/** A note on its own accepts nothing. On an accepted part, it stays accepted. */
export const WritesANote: Story = {
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("group", { name: "Feedback on Execution, Week 1" }));
    await userEvent.click(part.getByRole("button", { name: "Change the note" }));
    const box = part.getByRole("textbox", { name: "A note for them" });
    await expect(part.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.type(box, "Link the test too.");
    await userEvent.click(part.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ submissionId: "e1", part: "execution", says: "accepted", note: "Link the test too.", seen: { words: "w1", at: "2027-02-08T15:00:00.000Z", goesFor: 2 } });
    await waitFor(() => expect(part.queryByRole("textbox")).toBeNull());
  },
};

/** "Not yet" says what's missing. They can't send it without that. */
export const SaysNotYet: Story = {
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("group", { name: "Feedback on Execution, Week 3" }));
    await userEvent.click(part.getByRole("button", { name: "Not yet" }));
    const say = part.getByRole("button", { name: "Say not yet" });
    await expect(say).toBeDisabled();
    await userEvent.type(part.getByRole("textbox", { name: "What's missing" }), "Link the test.");
    await userEvent.click(say);
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ submissionId: "e3", part: "execution", says: "not-yet", note: "Link the test.", seen: { words: "w3", at: null, goesFor: 2 } });
    await waitFor(() => expect(part.queryByRole("textbox")).toBeNull());
  },
};

const answered = (more: object, rounds: Partial<Rounds> = {}) => ({ ...maya, semesters: maya.semesters.map((one) => ({ ...one, entries: one.entries.map((entry) => (entry.submissionId === "e3" ? { ...entry, rounds: { ...NO_ROUNDS, ...rounds }, feedback: { ...entry.feedback, execution: { words: "w3", feedback: { accepted: false, notYet: true, level: null, note: "Link the test.", at: "2027-02-20T15:00:00.000Z", changed: false, ...more } } } } : entry)) })) });
/** The last answer was "not yet". Accepting it starts without that note, or the fellow reads both. */
export const AcceptsAfterNotYet: Story = {
  args: { fellow: answered({ changed: true }, { execution: [{ claim: { text: "Search works, and I wrote it down.", link: "https://example.com/pulls/21" }, accepted: false, notYet: true, level: null, note: "Link the test.", at: "2027-02-20T15:00:00.000Z", resentAt: "2027-02-23T15:00:00.000Z" }] }) },
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("group", { name: "Feedback on Execution, Week 3" }));
    await expect(part.getByText("Not yet", { selector: "p" })).toBeVisible();
    // Their new words are marked, and the ones from before are under the note.
    await expect(within(canvasElement).getByText("down what I left out.", { selector: "ins" })).toBeVisible();
    await expect(part.getByText("Sent again on Tuesday, February 23. What's new is underlined.")).toBeVisible();
    await expect(part.getByText("Search works, and I wrote it down.")).toBeVisible();
    await expect(part.getByRole("button", { name: "Not yet" })).toBeDisabled();
    // It's still open, so a note alone isn't an answer.
    await expect(part.queryByRole("button", { name: /note/ })).toBeNull();
    await userEvent.click(part.getByRole("button", { name: "Accept for FE2" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ says: "accepted", note: "", seen: { goesFor: 2 } });
  },
};

const teamNote = { followUp: "", followedUp: false, by: "Priya Nair", mine: false, changed: false, team: "Night Owls" };
/** What staff wrote about the team is next to what the fellow did, for someone who can move up to FE4. */
export const WithTeamNotes: Story = {
  args: {
    fellow: {
      ...maya,
      badges: { level: 3, roles: [] },
      toward: null,
      teamNotes: [
        { ...teamNote, id: "n4", week: 6, worry: 4, text: "Two features are stuck in review.", at: "2027-03-26T20:00:00.000Z" },
        { ...teamNote, id: "n3", week: 5, worry: 3, text: "They split the map in two.", at: "2027-03-19T20:00:00.000Z" },
        { ...teamNote, id: "n2", week: 4, worry: 2, text: "Good demo.", at: "2027-03-12T20:00:00.000Z" },
        { ...teamNote, id: "n1", week: 3, worry: 1, text: "Clear plan.", at: "2027-03-05T20:00:00.000Z" },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = within(canvas.getByRole("region", { name: "Their team lately" }));
    await expect(card.getByText("4, Needs help this week")).toBeVisible();
    await expect(card.getByText(/doesn't count for or against anyone's level/)).toBeVisible();
    await expect(card.getByRole("link", { name: "what FE4 asks for" })).toHaveAttribute("href", "#what-levels-ask");
    await expect(card.getByText("Clear plan.")).not.toBeVisible();
    await userEvent.click(card.getByText("Show the one before"));
    await expect(card.getByText("Clear plan.")).toBeVisible();
  },
};

export const NothingYet: Story = { args: { fellow: { ...maya, badges: { level: 4, roles: [] }, entries: { ...maya.entries!, of: 0, turnedIn: 0, missing: 0, excused: 0, last: null }, weeks: [], write: null, toward: null, gave: [], semesters: [], next: null } } };

/** Someone who isn't a fellow anymore. Their level can only go back. */
export const FormerFellow: Story = {
  args: { fellow: { ...maya, roles: ["ALUMNI"], badges: { level: 2, roles: [] }, entries: null, write: null, toward: null, weeks: [], gave: [], semesters: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button", { name: /^Move to/ })).toBeNull();
    await expect(within(canvasElement).getByRole("button", { name: "Change the badges of Maya Okafor" })).toBeVisible();
  },
};

const roles = createFetchStub(() => jsonResponse({ ok: true }));
const decided = () => (roles.spy.mock.calls as unknown as [string, RequestInit][]).map(([to, init]) => [to, JSON.parse(String(init.body))] as const);

/** They met it, so it's one question. */
export const GivesARoleBadge: Story = {
  beforeEach: roles.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Their team finishes its Week 6 milestone")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Give TPM for Sprint 2" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/They met what TPM asks for in Sprint 2/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Give TPM" }));
    await waitFor(() => expect(decided()).toEqual([["/api/admin/badges/roles", { userId: "maya", teamId: "owls", sprint: 2, role: "TPM", give: true, note: "" }]]));
  },
};

/** One that wasn't met can still be given, and then it takes a few words. */
export const GivesOneThatWasntMet: Story = {
  beforeEach: roles.install,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Give Security for Sprint 2" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const give = dialog.getByRole("button", { name: "Give Security" });
    await expect(give).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Why?"), "The alert was a false one");
    await userEvent.click(give);
    await waitFor(() => expect(decided()[0]![1]).toMatchObject({ role: "SECURITY", give: true, note: "The alert was a false one" }));
  },
};

/** A click outside the window doesn't take the reason along, and Go back does. */
export const KeepsTheReason: Story = {
  beforeEach: roles.install,
  play: async ({ canvasElement }) => {
    const open = async () => {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Not this time for Sprint 2" }));
      return within(await within(document.body).findByRole("dialog"));
    };
    const gone = () => waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await userEvent.type((await open()).getByRole("textbox"), "Two reviews were late");
    await userEvent.keyboard("{Escape}");
    await gone();
    const again = await open();
    await expect(again.getByRole("textbox")).toHaveValue("Two reviews were late");
    await userEvent.click(again.getByRole("button", { name: "Go back" }));
    await gone();
    await expect((await open()).getByRole("textbox")).toHaveValue("");
  },
};

export const SaysNotThisTime: Story = {
  beforeEach: roles.install,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Not this time for Sprint 2" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/They don't see this/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Not this time" }));
    await waitFor(() => expect(decided()[0]![1]).toMatchObject({ role: "TPM", give: false }));
  },
};

/** Their instructor is looking. The homework is in the table of the section. */
export const WithAPrivateProfile: Story = {
  args: { hidden: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^You can't open their profile, so their homework isn't on this page/)).toBeVisible();
    await expect(within(canvasElement).getByRole("link", { name: "Who turned in what" })).toHaveAttribute("href", "/homework/review");
  },
};

/** For someone who also reads the homework and the AI help, everything about them is on this page. */
export const WithHomeworkAndAiHelp: Story = {
  args: {
    profileId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
    parts: {
      homework: { own: false, dropped: false, todo: [], items: [{ itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE", state: "turned-in", startedLate: false, at: new Date("2027-02-03T17:00:00Z"), href: "/homework/review/1", shared: null }] },
      helpUse: { own: false, limits: [], tokens: [], voice: [], code: null, models: null },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("navigation", { name: "On this page" })).getAllByRole("link").map(({ textContent }) => textContent)).toEqual(["Level", "Self-advocacy", "Homework", "AI help"]);
    await expect(canvas.getByRole("heading", { level: 2, name: "Homework" })).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 2, name: "AI help" })).toBeVisible();
    await expect(canvas.queryByText("Only TAs and instructors can open the homework itself.")).toBeNull();
    await expect(canvas.getByRole("link", { name: "See their profile" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
  },
};
