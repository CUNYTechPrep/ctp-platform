import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { TeamView } from "@/app/me/teams/work/[team]/team-view";
import { WorkView } from "@/app/me/teams/work/work-view";
import { Toaster } from "@/components/ui/sonner";
import { tellSignedOut } from "@/lib/auth/signed-out";
import { draftKey } from "@/lib/team-notes/drafts";
import type { TeamWork } from "@/lib/team-badges/work";
import type { TeamNote } from "@/lib/team-notes/notes";
import type { NotesPage, TeamToNote } from "@/lib/team-notes/service";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const place = { semesterId: "spring", track: "WEB_DEV" as const, cohortId: "c12", semester: "C12, Spring" };
const friday = { ...place, id: "friday", slug: "friday", name: "Friday 3:00 PM" };
const note = (id: string, more: Partial<TeamNote>): TeamNote => ({ id, week: 5, worry: 2, text: "The map works.", followUp: "", followedUp: false, by: "Priya Nair", mine: false, at: "2027-03-19T20:10:00.000Z", changed: false, ...more });
const team = (id: string, name: string, more: Partial<TeamToNote> = {}): TeamToNote => ({ id, name, project: "", people: ["Ana Reyes", "Sam Lee"], away: null, notes: [], before: [], followUps: [], ...more });

const waits = note("w4", { week: 4, worry: 3, text: "They wait for a list of buildings.", followUp: "Do they have the list?" });
const owls = team("owls", "Night Owls", {
  project: "A map of quiet places to study at night",
  before: [waits, note("w4b", { week: 4, worry: 4, by: "Daniel Park", text: "Nobody asked for the list yet." }), note("w3", { week: 3, worry: 1 })],
  followUps: [waits],
  away: [{ name: "Sam Lee", excused: true }],
});
const makers = team("makers", "Badge Makers", { notes: [note("n1", { worry: 5, text: "Two people do all of the work." })] });
const notes: NotesPage = { sections: [friday, { ...friday, id: "tuesday", slug: "tuesday", name: "Tuesday 6:30 PM" }], section: friday, weeks: [5, 4, 3], week: 5, teams: [makers, owls, team("trains", "Slow Trains")] };

async function pick(form: ReturnType<typeof within>, worry: string) {
  await userEvent.click(form.getByRole("combobox", { name: "How worried are you?" }));
  await userEvent.click(await within(document.body).findByRole("option", { name: worry }));
  await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
}

const meta = {
  title: "Pages/Teams this week",
  component: WorkView,
  // Without sprints on the platform there are only the notes, and here they start open.
  args: { userId: "priya", by: "name", open: true, notes, work: null, timeline: null, apps: [], helps: {} },
  parameters: { pathname: "/me/teams/work" },
  decorators: [(Story) => (<><Story /><Toaster /></>)],
  beforeEach: () => {
    localStorage.clear();
    // Which notes are open stays with the page in the browser's history, and every story is on the same one.
    window.history.replaceState({ ...window.history.state, noteFolds: {} }, "");
    const undo = put.install();
    return () => {
      undo();
      localStorage.clear();
    };
  },
} satisfies Meta<typeof WorkView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The line at the top names the teams without a note. Pick a number, write why, and save. */
export const AfterClass: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No note for Week 5 yet: Night Owls and Slow Trains.")).toBeVisible();
    await expect(canvas.getByText(/^Notes, Week 5: none yet, 1 to follow up/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Most worried first" })).toBeVisible();
    await expect(canvas.getByText("Week 4: 3 and 4")).toBeVisible();
    const form = within(canvas.getByRole("form", { name: "Your note about Night Owls" }));
    // Nothing is picked beforehand.
    await expect(form.getByRole("combobox", { name: "How worried are you?" })).toHaveTextContent("Pick one");
    await userEvent.type(form.getByLabelText("Why"), "Search is late");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await expect(form.getByRole("alert")).toHaveTextContent("Say how worried you are first.");
    await pick(form, "4, Needs help this week");
    await expect(form.getByText("Not saved yet. This browser keeps it for you.")).toBeVisible();
    await expect(localStorage.getItem(draftKey("priya", "owls", 5))).toContain("Search is late");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(within(document.body).getByText("Saved your note about Night Owls")).toBeVisible());
    await expect(JSON.parse(String(put.spy.mock.calls[0]![1]!.body))).toEqual({ teamId: "owls", week: 5, worry: 4, text: "Search is late", followUp: "", seen: null });
    await expect(localStorage.getItem(draftKey("priya", "owls", 5))).toBeNull();
  },
};

/** What someone typed before the page closed is there again. */
export const TypedBefore: Story = {
  beforeEach: () => localStorage.setItem(draftKey("priya", "trains", 5), JSON.stringify({ worry: 3, text: "Half a sentence", followUp: "", seen: null, at: Date.now() })),
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await expect(form.getByLabelText("Why")).toHaveValue("Half a sentence");
    await expect(form.getByRole("combobox", { name: "How worried are you?" })).toHaveTextContent("3, Slipping, check in with them");
  },
};

/** They signed out in another tab. What they typed here goes, also when this browser didn't keep it. */
export const SignedOutElsewhere: Story = {
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await userEvent.type(form.getByLabelText("Why"), "Half a sentence");
    localStorage.clear();
    tellSignedOut();
    await waitFor(() => expect(within(canvasElement).queryByDisplayValue("Half a sentence")).toBeNull());
    await expect(localStorage.length).toBe(0);
  },
};

/** A save that doesn't work keeps the words. */
export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    put.spy.mockImplementation(async () => jsonResponse({ message: "That class hasn't started yet." }, 409));
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await pick(form, "1, On track");
    await userEvent.type(form.getByLabelText("Why"), "Good");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(form.getByRole("alert")).toHaveTextContent("That class hasn't started yet."));
    await expect(form.getByLabelText("Why")).toHaveValue("Good");
  },
};

/** With the highest number on top. Someone who has a note reads it, and can change it. */
export const MostWorriedFirst: Story = {
  args: { by: "worried", notes: { ...notes, teams: [team("a", "Apples", { notes: [note("m", { mine: true, worry: 2, text: "Mine", changed: true })] }), makers] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Badge Makers", "Apples"]);
    await expect(canvas.getByText("Every team has a note for Week 5.")).toBeVisible();
    await expect(canvas.getByText("You, changed on March 19")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Change/ }));
    await expect(canvas.getByLabelText("Why")).toHaveValue("Mine");
    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    // The button they pressed is gone, so the keyboard goes on from what took its place.
    await waitFor(() => expect(canvas.getByRole("button", { name: /Change/ })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: /Add your note/ }));
    await expect(canvas.getByRole("form", { name: "Your note about Badge Makers" })).toBeVisible();
  },
};

/** What someone wanted to look at again goes away once it's done, and can come back. */
export const FollowUp: Story = {
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("region", { name: "To follow up with Night Owls" }));
    await userEvent.click(part.getByRole("button", { name: /Done/ }));
    await waitFor(() => expect(within(document.body).getByRole("button", { name: "Undo" })).toBeVisible());
    await expect(JSON.parse(String(put.spy.mock.calls[0]![1]!.body))).toEqual({ id: "w4", done: true, seen: expect.any(String) });
  },
};

/** Offline or signed out the page stays as it is. Loading it again would take what's typed along. */
export const FollowUpWhileSignedOut: Story = {
  play: async ({ canvasElement }) => {
    routerMock.refresh.mockClear();
    put.spy.mockImplementation(async () => jsonResponse({ message: "Sign in first." }, 401));
    const part = within(within(canvasElement).getByRole("region", { name: "To follow up with Night Owls" }));
    await userEvent.click(part.getByRole("button", { name: /Done/ }));
    await waitFor(() => expect(within(document.body).getByText("Sign in first.")).toBeVisible());
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

/** It was changed in another tab, so nothing is written over it without asking. */
export const ChangedSomewhereElse: Story = {
  args: { notes: { ...notes, teams: [team("a", "Apples", { notes: [note("m", { mine: true, text: "From my phone" })] })] } },
  beforeEach: () => localStorage.setItem(draftKey("priya", "a", 5), JSON.stringify({ worry: 3, text: "From my laptop", followUp: "", seen: null, at: Date.now() })),
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Apples" }));
    await expect(form.getByText("From my phone")).toBeVisible();
    await expect(form.getByRole("button", { name: /^Save/ })).toBeDisabled();
    await userEvent.click(form.getByRole("button", { name: "Keep what I typed" }));
    await expect(form.getByRole("button", { name: /^Save/ })).toBeEnabled();
    await expect(form.getByLabelText("Why")).toHaveValue("From my laptop");
  },
};

export const NoClassYet: Story = { args: { notes: { ...notes, weeks: [], week: null, teams: [] } } };
export const NoTeamsYet: Story = { args: { notes: { ...notes, teams: [] } } };

/** Every week of one team. */
export const OneTeam: Story = {
  render: () => <TeamView sprint={null} notes={{ id: "owls", name: "Night Owls", sectionId: "friday", notes: [...owls.before] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("list", { name: "Weeks before, Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 3: 1", "Week 4: 3 and 4"]);
    await expect(canvas.getByText("Nobody asked for the list yet.")).toBeVisible();
  },
};
export const OneTeamWithoutNotes: Story = { render: () => <TeamView sprint={null} notes={{ id: "owls", name: "Night Owls", sectionId: null, notes: [] }} /> };

const work = (closed: number, sprint: number, open: string[], reviewed: number) => ({ closed: Array.from({ length: closed }, (_, at) => `Issue ${at}`), closedInSprint: sprint, open, reviewedInSprint: reviewed });
const boardPlace = { id: "spring:WEB_DEV", name: "C12, Spring", semesterId: "spring", track: "WEB_DEV" } as TeamWork["place"];
const board: TeamWork = {
  place: boardPlace, sections: [{ id: "fri", name: "Friday" }, { id: "wed", name: "Wednesday" }], section: "fri", weeks: [6, 5, 4, 3], week: 6, homework: 5,
  teams: [
    { id: "owls", name: "Night Owls", noProject: false, plansHere: true, project: "A map of quiet places to study at night", hasRepo: true, plan: { done: 2, all: 3, finished: false }, standup: 5, people: [{ name: "Ana Lima", roles: ["TPM"], work: work(2, 5, ["Search by campus"], 1), homework: true, standup: { note: { did: "The map.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ben Cole" }, own: null } }, { name: "Ben Cole", roles: ["DevOps", "Security"], work: work(0, 4, [], 3), homework: false, standup: { note: null, own: null } }, { name: "Gus Hale", roles: [], work: null, homework: null, standup: { note: null, own: null } }] },
    { id: "boats", name: "Paper Boats", noProject: false, plansHere: false, project: "", hasRepo: false, plan: null, standup: null, people: [{ name: "Omar Haddad", roles: [], work: null, homework: true, standup: { note: null, own: null } }] },
    { id: "un", name: "Unassigned", noProject: true, plansHere: true, project: "", hasRepo: false, plan: null, standup: null, people: [{ name: "Fay Reed", roles: [], work: null, homework: false, standup: { note: null, own: null } }] },
  ],
};

const withWork = { open: false, notes: { ...notes, teams: [owls] }, work: board };

/** The teams that build one app are together, under its name. With the most worried first there are no groups. */
export const TeamsUnderTheirApp: Story = {
  args: { ...withWork, timelineOpen: true, apps: [{ name: "Quiet Campus", about: "A map of quiet places.", teams: ["owls"], elsewhere: ["Day Larks"], blocked: [{ id: "a", warn: true, parts: [{ text: "Search by campus", url: "https://github.com/example/map/issues/7" }, { text: " can't start until Day Larks finishes Send readings to the map, and both are due Mar 12." }] }] }], helps: { boats: ["Day Larks", "Night Owls"] }, timeline: { sprints: [], now: new Date("2027-03-08T15:00:00Z"), waits: [], teams: [{ id: "owls", name: "Night Owls", is: "shown", features: [], unplaced: 0 }] } },
  play: async ({ canvas }) => {
    const app = canvas.getByRole("region", { name: "Quiet Campus" });
    await expect(app).toHaveTextContent("A map of quiet places. Day Larks builds it too, in another section.");
    await expect(within(app).getAllByRole("region").map((one) => one.getAttribute("aria-labelledby")).filter(Boolean)).toEqual(["team-owls"]);
    await expect(within(canvas.getByRole("region", { name: "Other teams" })).getByRole("heading", { name: "Paper Boats" })).toBeVisible();
    await expect(canvas.getByText("Helps Day Larks and Night Owls with reviews.")).toBeVisible();
    await expect(canvas.getAllByText(/^Helps /)).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: "The whole semester" })).toHaveAttribute("href", "/me/teams/work?section=friday&week=6&timeline=open&show=all");
    // Another week keeps the timeline as it is.
    await expect(within(canvas.getByRole("navigation", { name: "Week" })).getAllByRole("link")[1]).toHaveAttribute("href", "/me/teams/work?section=friday&week=5&timeline=open");
  },
};

/** Who does what on each team, with the notes folded under it. The line of the notes says how many there are and not what's in them. */
export const WhoDoesWhat: Story = {
  args: withWork,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Week 6: 2 of 3 features done.")).toBeVisible();
    await expect(canvas.getByText("It doesn't have a repo on the platform yet, so there's only homework here.")).toBeVisible();
    const rows = within(canvas.getByRole("table", { name: "Who's doing what on Night Owls" })).getAllByRole("row");
    await expect(rows.map((row) => [...row.children].map(({ textContent }) => textContent))).toEqual([
      ["Fellow", "Closed this week", "Closed this sprint", "On now", "PRs reviewed", "Week 5 homework"],
      ["Ana LimaTPM", "2", "5", "Search by campus", "1", "Complete"],
      ["Ben ColeDevOpsSecurity", "Nothing yet", "4", "No open issue", "3", "Not yet"],
      ["Gus Hale", "No GitHub account on the platform", "None"],
    ]);
    await expect(within(canvas.getByRole("table", { name: "Who's doing what on Paper Boats" })).getAllByRole("columnheader")).toHaveLength(2);
    const standup = within(canvas.getByRole("region", { name: "Standup of Night Owls" }));
    await expect(standup.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Ana LimaDidThe map.NextSearch.Ben Cole wrote this on March 5", "Ben ColeNot filled in", "Gus HaleNot filled in"]);
    await expect(canvas.queryByRole("region", { name: "Standup of Paper Boats" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Everything about Night Owls" })).toHaveAttribute("href", "/me/teams/work/owls?section=friday&from=6");
    // Someone on a team sees its work here, and nothing of the notes.
    await expect(canvas.queryByRole("link", { name: "Everything about Paper Boats" })).toBeNull();
    await expect(canvas.queryByText(/^Notes, Week 5.*of Paper Boats$/)).toBeNull();
    // Nor that something needs a look. The order would say who they worry about, so it's not there either.
    const fold = canvas.getByText(/^Notes, Week 5: none yet/);
    await expect(fold).not.toHaveTextContent("follow up");
    await expect(canvas.queryByRole("link", { name: "Most worried first" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/me/teams/work?section=friday&week=6&notes=open");
    await expect(fold.closest("details")).not.toHaveAttribute("open");
    await userEvent.click(fold);
    await expect(canvas.getByRole("region", { name: "To follow up with Night Owls" })).toBeVisible();
    await expect(canvas.getByText("Sam Lee (excused)", { exact: false })).toBeVisible();
    await expect(canvas.getByRole("form", { name: "Your note about Night Owls" })).toBeVisible();
    await expect(canvas.getByText("It doesn't plan on the platform.")).toBeVisible();
  },
};

/** An address with the order in it says nothing either while the notes are folded. */
export const TheOrderWithTheNotesFolded: Story = {
  args: { by: "worried", open: false, notes: { ...notes, teams: [team("a", "Apples"), makers] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Apples", "Badge Makers"]);
    await expect(canvas.getByRole("link", { name: "Folded, for a screen in class" })).toHaveAttribute("aria-current");
  },
};

/** Folded closes every team's notes, also the ones that someone opened by hand. A folded line says when a note isn't saved yet. */
export const FoldedAgain: Story = {
  args: { open: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const folds = canvas.getAllByText(/^Notes, Week 5/).map((line) => line.closest("details")!);
    await expect(folds.map(({ open }) => open)).toEqual([false, false, false]);
    await userEvent.click(canvas.getAllByText(/^Notes, Week 5/)[2]!);
    await userEvent.type(within(canvas.getByRole("form", { name: "Your note about Slow Trains" })).getByLabelText("Why"), "Half a sentence");
    canvas.getByRole("link", { name: "Open" }).addEventListener("click", (event) => event.preventDefault());
    const folded = canvas.getByRole("link", { name: "Folded, for a screen in class" });
    folded.addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(folded);
    await expect(folds.map(({ open }) => open)).toEqual([false, false, false]);
    await waitFor(() => expect(canvas.getAllByText(", and yours isn't saved yet")).toHaveLength(1));
    await expect(canvas.getByText(", and yours isn't saved yet")).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Open" }));
    await expect(folds.map(({ open }) => open)).toEqual([true, true, true]);
  },
};

/** They folded one by hand and came back with the browser. It's still folded, because the page can be on a screen in class. */
export const StaysFoldedOnTheWayBack: Story = {
  beforeEach: () => window.history.replaceState({ ...window.history.state, noteFolds: { owls: false } }, ""),
  play: async ({ canvasElement }) => {
    const folds = within(canvasElement).getAllByText(/^Notes, Week 5/).map((line) => line.closest("details")!);
    await expect(folds.map(({ open }) => open)).toEqual([true, false, true]);
  },
};

/** The way back goes to the same team, week and order. */
export const BackToTheSameTeam: Story = {
  render: () => <TeamView from="5" worried open sprint={null} notes={{ id: "owls", name: "Night Owls", sectionId: "friday", notes: [...owls.before] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: /Teams this week/ })).toHaveAttribute("href", "/me/teams/work?section=friday&week=5&by=worried&notes=open#team-owls");
  },
};

/** CTP staff who may not read the section's homework don't see that column. */
export const WithoutHomework: Story = {
  args: { ...withWork, work: { ...board, homework: null } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("columnheader", { name: "Week 5 homework" })).toBeNull();
    await expect(within(canvasElement).queryByRole("table", { name: "Who's doing what on Paper Boats" })).toBeNull();
  },
};
