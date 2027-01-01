import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { TeamView } from "../../app/me/teams/work/[team]/team-view";
import { OwnPlanView } from "../own-plan-view";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { RepoWork } from "../../lib/team-badges/milestones";
import { clashesOf } from "../../lib/team-plan/clashes";
import { askAtStandup, beforeClosing, sprintWork } from "../../lib/team-plan/sprint";
import type { OwnSprint, SprintToRead } from "../../lib/team-plan/sprints";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const URL = "https://github.com/example-night-owls/study-map";
const day = (number: number) => new Date(Date.UTC(2027, 1, 12 + number, 20));
/** Class every Friday, Week 5 on March 5. Sprint 2 is Weeks 5 and 6. */
const classes = Array.from({ length: 13 }, (_, at) => ({ week: at + 1, startsAt: day((at - 1) * 7) }));
const [BEFORE, NOW] = [day(16), day(24)];

const feature = (number: number, title: string, week: number | null, closed: Date | null = null, opened: Date | null = day(-3)) => ({ number, title, url: `${URL}/issues/${number}`, done: closed !== null, week, size: number === 7 ? ("large" as const) : number === 4 ? ("small" as const) : null, opened, closed });
const features = [feature(3, "Quiet hours filter", 4), feature(4, "Search by name", 5, day(17)), feature(5, "Sign-in errors", 5), feature(6, "Subway directions", 6, day(23)), feature(7, "Search by campus", 6), feature(9, "Rooms by floor", 6, null, day(19)), feature(8, "Photos of a room", null)];
const repoOf = (of: RepoWork["features"]): RepoWork => {
  const pull = (number: number, title: string, more = {}) => ({ number, title, url: `${URL}/pull/${number}`, draft: false, reviewed: false, approved: false, closed: null as Date | null, merged: false, closing: [] as number[], ...more });
  const plans: RepoWork["plans"] = new Map([4, 5, 6].filter((week) => of.some((one) => one.week === week)).map((week) => [week, { url: `${URL}/milestone/${week}`, features: of.filter((one) => one.week === week).map((one) => ({ ...one, assigneeIds: one.number === 9 ? [] : ["7"] })), unseen: false }]));
  return { url: URL, repoId: "1", isPrivate: false, plans, features: of, issues: [], reviews: [], pulls: [pull(21, "Sign-in errors in plain words", { closing: [5] }), pull(22, "Colors", { draft: true })] };
};
const repo = repoOf(features);
const leftFrom = (week: number) => `Left from Sprint ${Math.floor((week - 1) / 2)}`;
/** Search by campus is due with what it waits for, and the Day Larks wait for the team. */
const inTheWay: OwnSprint["waits"] = clashesOf(
  [
    { blocked: { id: "map#7", title: "Search by campus", url: `${URL}/issues/7`, team: "Night Owls", teamId: "owls", due: classes[5]!.startsAt }, by: { is: "feature", state: "open", id: "meter#2", title: "Send readings to the map", url: "https://github.com/example-day-larks/noise-meter/issues/2", team: "Day Larks", teamId: "larks", due: classes[5]!.startsAt } },
    { blocked: { id: "meter#3", title: "Readings by room", url: "https://github.com/example-day-larks/noise-meter/issues/3", team: "Day Larks", teamId: "larks", due: classes[5]!.startsAt }, by: { is: "feature", state: "open", id: "map#9", title: "Rooms by floor", url: `${URL}/issues/9`, team: "Night Owls", teamId: "owls", due: classes[5]!.startsAt } },
  ],
  { id: "owls", you: true },
  { from: classes[3]!.startsAt, until: classes[5]!.startsAt },
);
const people = [["ana", "Ana Lima"], ["ben", "Ben Cole"], ["maya", "Maya Okafor"]].map(([member, name]) => ({ member: member!, name: name!, you: member === "ana" }));
const held = (id: string, name: string, member: string | null) => ({ id, name, holder: member ? { member, name: people.find((one) => one.member === member)!.name } : null });
const AT = "2027-03-01T21:00:00.000Z";
const note = { did: "The map.", next: "Search.", inTheWay: "", at: AT, by: "Ana Lima" };
const notes = [5].map((week) => ({ week, people: people.map(({ name }, at) => ({ name, standup: { note: at === 0 ? note : null, own: null } })) }));

const STAR = "Students without a quiet home find a place to study within ten minutes.";
const planning: OwnSprint = {
  id: "owls", name: "Night Owls", project: "A map of quiet places to study at night", northStar: { text: STAR, at: AT }, cohort: "C12, Spring", sprints: [1, 2], later: [3, 4, 5].map((sprint) => ({ sprint, written: false })), coming: null, sprint: 2, weeks: [5, 6], stage: "plan", starts: classes[4]!.startsAt, ends: classes[5]!.startsAt, over: false, canStart: true, needs: "Platform is empty, so the sprint can't start yet.", late: false,
  tpm: { name: "Ana Lima", you: true }, people,
  roles: [held("TPM", "TPM", "ana"), held("DEVOPS", "DevOps", "ben"), held("SECURITY", "Security", "ana"), held("PLATFORM", "Platform", null)],
  plan: { text: { goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "" }, at: AT, by: "Ana Lima" }, retro: null, tryNow: "Smaller pull requests, a review within a day.",
  work: sprintWork(repo, [5, 6], classes, BEFORE, { leftFrom }), waits: { clashes: [], waits: [] }, nudge: null, partner: false, ask: null, notes: [], standup: null, closed: null, open: { plan: true, retro: false }, before: [],
};
const progress: OwnSprint = {
  ...planning, stage: "progress", needs: null, work: sprintWork(repo, [5, 6], classes, NOW, { leftFrom }), ask: askAtStandup(repo, classes, NOW), notes,
  standup: { id: "owls", name: "Night Owls", cohort: "C12, Spring", weeks: [5], week: 5, sprint: 2, opens: { week: 6, at: "2027-03-12T19:00:00.000Z", wait: 2 * 86_400_000 }, locked: false, tpm: planning.tpm, people: people.map((person, at) => ({ ...person, note: at === 0 ? note : null, own: null })) },
};
/** The last class, where the team plans the next one too. */
const ending: OwnSprint = { ...progress, sprints: [1, 2, 3], later: planning.later.slice(1), open: { plan: false, retro: true }, over: true, ask: null, work: sprintWork(repo, [5, 6], classes, day(29), { leftFrom }), before: beforeClosing({ left: 3, unwritten: [5], retro: false, next: { sprint: 3, goal: false, tpm: false } }) };
const finished: OwnSprint = { ...ending, stage: "finished", standup: null, open: { plan: false, retro: false }, retro: { text: { wentWell: "Pairing on search.", change: "Reviews waited too long.", tryNext: "Ask for a review in standup." }, at: AT, by: "Ana Lima" }, closed: { at: day(28), by: "Ana Lima", features: { all: 5, done: 2, left: [5, 7, 9] } } };
const toRead = ({ people: _people, standup: _standup, ...team }: OwnSprint, reopens = false): SprintToRead => ({ ...team, reopens, notesHere: true });

const post = createFetchStub(() => jsonResponse({ ok: true }));
const late = createFetchStub(() => jsonResponse({ error: "conflict", message: "Someone else changed this since you opened the page. It shows the latest now." }, 409));
const signedOut = createFetchStub(() => jsonResponse({ error: "unauthorized", message: "Sign in first." }, 401));
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);
const stages = (canvas: ReturnType<typeof within>) => within(canvas.getByRole("list", { name: "Stages of the sprint" })).getAllByRole("listitem");

const meta = {
  title: "Pages/Team plan",
  component: OwnPlanView,
  args: { frame: { pages, current: "/me/team" }, teams: [planning] },
  parameters: { pathname: "/me/team" },
  beforeEach: post.install,
  decorators: [(Story) => <><Story /><Toaster /></>],
} satisfies Meta<typeof OwnPlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two features can't be done in time, and everything is due at the last class. It says so, and the sprint can start all the same. */
export const FeaturesInTheWay: Story = {
  args: { teams: [{ ...planning, waits: inTheWay, nudge: { all: classes[5]!.startsAt, by: classes[4]!.startsAt, first: { title: "Rooms by floor", url: `${URL}/issues/9`, waitedFor: true } } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Everything is due Mar 12. Which one could be done by Mar 5?")).toBeVisible();
    const box = within(canvas.getByRole("group", { name: "Features in each other's way" }));
    await expect(box.getByText("2 features can't be done in time like this")).toBeVisible();
    await expect(box.getAllByRole("listitem")[0]).toHaveTextContent("Day Larks can't start Readings by room until you finish Rooms by floor, and both are due Mar 12.");
    await userEvent.click(box.getAllByText("Three ways out")[0]!);
    await expect(box.getByText(/^Ask Day Larks to leave/)).toHaveTextContent("Ask Day Larks to leave Readings by room for later: take off its milestone on GitHub, and it goes to the Backlog.");
    // One is large, and it asks whether it can be two.
    await expect(canvas.getByText("One feature is large. Can you split it?")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Start the sprint" })).toBeEnabled();
  },
};
/** The same while the sprint is on. */
export const InTheWayWhileItRuns: Story = { args: { teams: [{ ...progress, waits: inTheWay }] } };

/** What they build and who it's for, above every sprint. The plan says when there's none yet. */
export const WritingTheNorthStar: Story = {
  args: { teams: [{ ...planning, northStar: { text: "", at: null } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 2, name: "A map of quiet places to study at night" })).toBeVisible();
    await expect(canvas.getByText(/^You don't have a North Star yet\./)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Write your North Star" }));
    await expect(canvas.getByRole("button", { name: "Save the North Star" })).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Your North Star" }), "Nobody studies on the stairs.{Enter}");
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PATCH", { teamId: "owls", text: "Nobody studies on the stairs.", seen: null }]]));
    // It never stands in the way of the sprint.
    await expect(canvas.getByRole("button", { name: "Start the sprint" })).toBeEnabled();
  },
};

export const ChangingTheNorthStar: Story = {
  args: { teams: [progress] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(STAR)).toBeVisible();
    await expect(canvas.getByText("Your North Star, last changed on March 1.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Change the North Star" }));
    const box = canvas.getByRole("textbox", { name: "Your North Star" });
    await expect(box).toHaveValue(STAR);
    late.install();
    await userEvent.clear(box);
    await userEvent.type(box, "Mine");
    await userEvent.click(canvas.getByRole("button", { name: "Save the North Star" }));
    await waitFor(() => expect(within(document.body).getByText(/Someone else changed this/)).toBeVisible());
    await expect(box).toHaveValue("Mine");
  },
};

/** A teammate saves another one while someone types. Theirs shows up, and what's typed stays. */
export const TheNorthStarChangesMeanwhile: Story = {
  render: function Meanwhile(args) {
    const [star, setStar] = useState(planning.northStar);
    return (
      <>
        <button type="button" onClick={() => setStar({ text: "Theirs", at: "2027-03-02T21:00:00.000Z" })}>A teammate saves</button>
        <OwnPlanView {...args} teams={[{ ...planning, northStar: star }]} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Change the North Star" }));
    const box = canvas.getByRole("textbox", { name: "Your North Star" });
    await userEvent.clear(box);
    await userEvent.type(box, "Mine");
    // The page doesn't open the next standup by itself then.
    await expect(canvasElement.querySelector("[data-unsaved-sprint]")).not.toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "A teammate saves" }));
    await expect(await canvas.findByText(/It says now: “Theirs”/)).toBeVisible();
    await expect(box).toHaveValue("Mine");
    await userEvent.click(canvas.getByRole("button", { name: "Save the North Star" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PATCH", { teamId: "owls", text: "Mine", seen: "2027-03-02T21:00:00.000Z" }]]));
    // The form is gone, and the button that opened it has the focus.
    await waitFor(() => expect(canvas.getByRole("button", { name: "Change the North Star" })).toHaveFocus());
  },
};

/** Before it starts there's one form, with the roles and how much is in each week. Starting saves what's typed first. */
export const Planning: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("navigation", { name: "Sprints" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["Sprint 1", "Sprint 2"]);
    await expect(canvas.getByText(/^You can pick roles for later too:/)).toHaveTextContent("Sprint 3, Sprint 4, Sprint 5");
    await expect(stages(canvas).map((stop) => stop.getAttribute("aria-current"))).toEqual(["step", null, null]);
    await expect(canvas.getByText(/Smaller pull requests/)).toBeVisible();
    await expect(canvas.getByText(/Is it still true\?/)).toBeVisible();
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    await expect(within(canvas.getByRole("list", { name: "Milestones" })).getByText("Week 5: 2 features, 3 points")).toBeVisible();
    await expect(canvas.getByText(/^A small feature is 1 point/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Backlog" })).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Quiet hours filter #3Left from Sprint 1", "Photos of a room #8"]);
    // The roles are the one thing that holds it back.
    await expect(canvas.getByText("Platform is empty, so the sprint can't start yet.")).toBeVisible();
    await expect(canvas.getByText(/^It starts by itself at class on .*, once every role has someone\.$/)).toBeVisible();
    await expect(canvas.queryByText(/On pace to finish/)).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Start the sprint" }));
    await waitFor(() => expect(sent()).toEqual([
      ["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: { goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "The buildings" }, seen: AT, standIn: false }],
      ["/api/me/team-sprint", "POST", { teamId: "owls", sprint: 2, standIn: false, step: "start" }],
    ]));
  },
};

const [LATER, ...MORE] = ["Photos of a room", "Dark map", "Save a favorite spot", "Hours on holidays", "A list next to the map", "Walking time", "Share a spot"].map((title, at) => feature(30 + at, title, at === 0 ? 9 : null));
const comingWork = sprintWork(repoOf([...features.slice(0, 6), LATER!, ...MORE]), [7, 8], classes, NOW, { upTo: 6, leftFrom });
/** Its first class was already, and it waits for one role. */
export const WaitingForARole: Story = {
  args: { teams: [{ ...planning, late: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Platform is empty, so the sprint can't start yet.")).toBeVisible();
    await expect(canvas.getByText("It starts as soon as every role has someone.")).toBeVisible();
    await expect(stages(canvas)[1]).toHaveTextContent("In progressOnce every role has someone");
  },
};
/** Nobody plans it yet, so there's no form. It says when, and it has the roles, what someone wrote before, and the Backlog. */
export const NextSprint: Story = {
  args: { teams: [{ ...planning, sprint: 3, sprints: [1, 2, 3], later: planning.later.slice(1), coming: { opens: classes[5]!.startsAt }, weeks: [7, 8], starts: classes[6]!.startsAt, ends: classes[7]!.startsAt, canStart: false, tryNow: null, open: { plan: false, retro: false }, work: comingWork }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You plan this sprint in class on Fri, Mar 12. Until then, ideas go in the Backlog.")).toBeVisible();
    await expect(stages(canvas).map((stop) => stop.getAttribute("aria-current"))).toEqual([null, null, null]);
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: "Goal" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^Start|^Save the plan/ })).toBeNull();
    // Roles can be picked for every sprint.
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    // What's left comes first, and then one with a week that nobody plans yet. The rest of a long list opens.
    await expect(within(canvas.getByRole("list", { name: "Backlog" })).getAllByRole("listitem").slice(0, 3).map((row) => row.textContent)).toEqual(["Quiet hours filter #3Left from Sprint 1", "Sign-in errors #5Left from Sprint 2", "Photos of a room #30"]);
    await userEvent.click(canvas.getByText("Show the 4 others"));
    await expect(within(canvas.getByRole("list", { name: "The rest of the Backlog" })).getAllByRole("listitem")).toHaveLength(4);
  },
};

/** Someone who isn't the TPM can pick roles and reads the rest, and can do it when the TPM isn't there. */
export const SomeoneElse: Story = {
  args: { teams: [{ ...planning, tpm: { name: "Ana Lima", you: false } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Start the sprint" })).toBeNull();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll do it" }));
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toHaveValue("Search works for every campus.");
  },
};

/** While it's on: the goal, who has which role, the burndown, each feature once, and the standup. */
export const InProgress: Story = {
  args: { teams: [progress] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(stages(canvas).map((stop) => stop.getAttribute("aria-current"))).toEqual([null, "step", null]);
    await expect(canvas.getByText("3 features left: 8 of 11 points. That's about 5 points behind the line.")).toBeVisible();
    const week5 = within(canvas.getByRole("list", { name: "Features of Week 5" }));
    await expect(week5.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Search by name #4SmallDone", expect.stringContaining("No size, so it counts as mediumPull request #21: no review yetLate")]);
    await expect(within(canvas.getByRole("list", { name: "Features of Week 6" })).getByText("Nobody has it yet")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Not in this sprint's milestones" })).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Colors #22Pull request. Draft"]);
    for (const { title } of features) await expect(canvas.getAllByText(title, { exact: false }).filter((one) => one.tagName === "A").length).toBeLessThanOrEqual(title === "Sign-in errors" ? 2 : 1);
    await expect(within(canvas.getByRole("list", { name: "Points left at the end of each day" })).getAllByRole("listitem").length).toBeGreaterThan(5);
    await expect(canvas.getByText(/Ask at standup:/)).toBeVisible();
    await expect(canvas.getByText(/^Week 6 opens .*These are the notes from Week 5\.$/)).toBeVisible();
    // The boxes of the plan are there for whoever needs them.
    await expect(canvas.getByRole("textbox", { name: "Goal", hidden: true })).not.toBeVisible();
    await userEvent.click(canvas.getByText("Change the plan or the roles"));
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /^Start|^Finish/ })).toBeNull();
  },
};

/** Around the last class: the retro is the last step, and then it locks. */
export const Finishing: Story = {
  args: { teams: [ending] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Finish the sprint" })).toHaveAttribute("href", "#finish");
    await expect(canvas.getByText("3 features weren't done by the last class: 8 of 11 points.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/3 features aren't done/)).toBeVisible());
    await expect(dialog.getByText(/The retro is empty/)).toBeVisible();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Finish and lock it" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "POST", { teamId: "owls", sprint: 2, standIn: false, step: "finish" }]]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** What didn't save stays in its boxes. */
export const ChangedMeanwhile: Story = {
  args: { teams: [ending] },
  beforeEach: late.install,
  play: async ({ canvasElement }) => {
    late.spy.mockClear();
    const canvas = within(canvasElement);
    const address = spyOn(window.history, "replaceState").mockImplementation(() => {});
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(within(document.body).getByText(/Someone else changed this/)).toBeVisible());
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    // It stays on this sprint, also when a teammate finished it and the next one would open.
    await expect(address).toHaveBeenLastCalledWith(window.history.state, "", "/me/team?sprint=2");
    address.mockRestore();
  },
};

/** Signed out since the page opened. It stays as it is, so what's typed isn't lost. */
export const NotSaved: Story = {
  args: { teams: [ending] },
  beforeEach: signedOut.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    routerMock.refresh.mockClear();
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(within(document.body).getByText("Sign in first.")).toBeVisible());
    await waitFor(() => expect(canvas.getByRole("button", { name: "Save the retro" })).toBeEnabled());
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

/** The plan is saved and the start isn't, so the page gets the saved plan. The next save would clash with it otherwise. */
export const SavedAndNotStarted: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    routerMock.refresh.mockClear();
    post.spy.mockImplementation(async (_input, init) => (init?.method === "POST" ? jsonResponse({}, 503) : jsonResponse({ ok: true })));
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Start the sprint" }));
    await waitFor(() => expect(sent().map(([, method]) => method)).toEqual(["PUT", "POST"]));
    await expect(await within(document.body).findByText("The plan is saved, and the sprint didn't start")).toBeInTheDocument();
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

const theirs = { text: { wentWell: "The new map.", change: "", tryNext: "" }, at: "2027-03-12T20:30:00.000Z", by: "Ben Cole" };
/** The page gets something newer, like it does after a save or when someone comes back to it. */
function Newer({ teams, next, frame }: { teams: OwnSprint[]; next: OwnSprint; frame: Parameters<typeof OwnPlanView>[0]["frame"] }) {
  const [now, setNow] = useState(teams);
  return (
    <>
      <button type="button" onClick={() => setNow([next])}>The page gets newer</button>
      <OwnPlanView frame={frame} teams={now} />
    </>
  );
}

/** Typed words aren't lost: not when a teammate saves first, not by finishing the sprint, and not by leaving without a question. */
export const TypedAndNotSaved: Story = {
  args: { teams: [ending] },
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={{ ...ending, retro: theirs }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Sprint 3" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("heading", { name: "Save the retro first" })).toBeVisible());
    await expect(dialog.queryByRole("button", { name: "Finish and lock it" })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Ben Cole saved this retro while you were typing.");
    await expect(canvas.getByText("The new map.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    await expect(canvas.getByRole("button", { name: "Save the retro" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Keep what I typed" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", expect.objectContaining({ part: "retro", seen: theirs.at, text: { wentWell: "Pairing", change: "", tryNext: "" } })]]));
  },
};

/** The next week's notes open by themselves, and not over a plan or a retro that isn't saved. */
export const TypingWhenTheNextWeekOpens: Story = {
  tags: ["!design-system"],
  args: { teams: [{ ...ending, standup: { ...ending.standup!, opens: { week: 6, at: "2027-03-12T19:00:00.000Z", wait: 1500 } } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    routerMock.refresh.mockClear();
    const address = spyOn(window.history, "replaceState").mockImplementation(() => {});
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await waitFor(() => expect(canvas.getByText(/^Week 6 is open now\..*Save what you typed, then/)).toBeVisible(), { timeout: 5000 });
    address.mockRestore();
    await expect(routerMock.refresh).not.toHaveBeenCalled();
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
  },
};

/** A teammate finished the sprint while someone typed. Their words stay on the page, to copy. */
export const FinishedWhileTyping: Story = {
  args: { teams: [ending] },
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={finished} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Standups on time");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Copy it from here");
    await expect(canvas.getByText("Standups on time")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Drop what I typed" }));
    await expect(canvas.queryByText("Standups on time")).toBeNull();
  },
};

const lockedNotes = { ...ending.standup!, locked: true, opens: null };
/** Standup notes that aren't saved stay in their boxes when the sprint starts, and when someone finishes it. */
export const NotesStayInTheirBoxes: Story = {
  args: { teams: [{ ...planning, notes, standup: progress.standup }] },
  render: function Render({ frame, teams }) {
    const [now, setNow] = useState(teams);
    return (
      <>
        <button type="button" onClick={() => setNow([ending])}>The sprint starts</button>
        <button type="button" onClick={() => setNow([{ ...finished, standup: lockedNotes }])}>Someone finishes it</button>
        <OwnPlanView frame={frame} teams={now} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = () => canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.type(box(), "The search page");
    await userEvent.click(canvas.getByRole("button", { name: "The sprint starts" }));
    await expect(box()).toHaveValue("The search page");
    // Finishing would lock them.
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("heading", { name: "Save the standup notes first" })).toBeVisible());
    await expect(dialog.queryByRole("button", { name: "Finish and lock it" })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    // A teammate does it all the same.
    await userEvent.click(canvas.getByRole("button", { name: "Someone finishes it" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Copy it from here");
    await expect(box()).toHaveValue("The search page");
    await expect(box()).toHaveAttribute("readonly");
    await expect(canvas.queryByRole("button", { name: /^Save/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Drop what I typed" }));
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

/** The address keeps the sprint that's on the page, so it stays there once it's finished. */
export const KeepsTheSprint: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    const before = window.location.href;
    window.history.replaceState(null, "", "/me/team");
    return () => window.history.replaceState(null, "", before);
  },
  play: async () => {
    await waitFor(() => expect(window.location.search).toBe("?sprint=2"));
  },
};

/** What's typed about one sprint stays out of the next one's boxes. */
export const AnotherSprint: Story = {
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={{ ...planning, sprint: 3, weeks: [7, 8], sprints: [1, 2, 3], plan: null }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("form", { name: "Plan of Sprint 3" })).toBeVisible();
    for (const box of canvas.getAllByRole("textbox")) await expect(box).toHaveValue("");
  },
};

/** Nothing can change, and the details are folded. */
export const Finished: Story = {
  args: { teams: [finished] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ana Lima finished it on March 12, with 2 of 5 features done. Left: #5, #7, and #9.")).toBeVisible();
    await expect(canvas.getByText("Pairing on search.")).toBeVisible();
    for (const role of ["textbox", "combobox", "button"] as const) await expect(within(canvas.getByRole("region", { name: "Night Owls" })).queryByRole(role)).toBeNull();
    await expect(canvas.queryByRole("list", { name: "Features of Week 5" })).not.toBeVisible();
    await userEvent.click(canvas.getByText("Milestones"));
    await expect(canvas.getByRole("list", { name: "Features of Week 5" })).toBeVisible();
  },
};

/** A partner's repo never has the app. The page has what the team writes, and doesn't say that something is missing. */
export const PartnersTeam: Story = {
  args: { teams: [{ ...progress, partner: true, work: null, ask: null }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/GitHub app|on GitHub/)).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Milestones" })).toBeNull();
  },
};
export const PartnersTeamPlans: Story = {
  args: { teams: [{ ...planning, partner: true, work: null }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toBeVisible();
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    await expect(canvas.getByRole("region", { name: "Night Owls" })).not.toHaveTextContent(/GitHub|Backlog|[Mm]ilestone/);
  },
};
/** The next one says when it's planned, and no word about a Backlog that the team doesn't have. */
export const PartnersNextSprint: Story = {
  args: { teams: [{ ...planning, partner: true, sprint: 3, sprints: [1, 2, 3], later: planning.later.slice(1), coming: { opens: classes[5]!.startsAt }, weeks: [7, 8], starts: classes[6]!.startsAt, ends: classes[7]!.startsAt, canStart: false, tryNow: null, open: { plan: false, retro: false }, work: null }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You plan this sprint in class on Fri, Mar 12.")).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Night Owls" })).not.toHaveTextContent(/GitHub|Backlog|[Mm]ilestone/);
  },
};
export const WithoutTheApp: Story = { args: { teams: [{ ...planning, tpm: null, plan: null, tryNow: null, work: null, roles: planning.roles.map((role) => ({ ...role, holder: null })) }] } };
/** In a repo with other teams, an issue is the team's by its label. And nobody finished this sprint, so the roles further down can be another one's. */
export const InASharedRepo: Story = {
  args: { teams: [ending], more: { repoLabels: ["module: map"], people: [{ name: "Ana Lima", profile: null, image: null, you: true, done: null, roles: ["TPM"] }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Something missing\?/)).toHaveTextContent("Your team shares its repo, so a feature needs your team's label module: map too.");
    await expect(canvas.getByText("The roles here are for the sprint that's on now.")).toBeVisible();
  },
};
export const NothingPlanned: Story = { args: { teams: [{ ...progress, work: sprintWork(repoOf([]), [5, 6], classes, NOW), ask: null }] } };

/** For a TA, an instructor or staff: the same page, with nothing to change. */
export const ForATeacher: Story = {
  render: () => <TeamView sprint={toRead(progress)} notes={{ id: "owls", name: "Night Owls", sectionId: "friday", notes: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(STAR)).toBeVisible();
    await expect(within(canvasElement).queryByRole("button", { name: /North Star/ })).toBeNull();
    await expect(within(within(canvasElement).getByRole("region", { name: "Team notes" })).getByText("No notes yet.")).toBeVisible();
    const canvas = within(within(canvasElement).getByRole("region", { name: "Night Owls" }));
    await expect(canvas.getAllByText("Not filled in")).toHaveLength(2);
    for (const role of ["textbox", "combobox", "button"] as const) await expect(canvas.queryByRole(role)).toBeNull();
  },
};
/** What the team wrote for later, from when it could plan further ahead, is still there to read. */
export const ForATeacherWithLaterPlans: Story = {
  render: () => <TeamView sprint={toRead({ ...progress, later: [{ sprint: 3, written: true }, { sprint: 4, written: false }] })} notes={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^The team wrote something for later:/)).toHaveTextContent("The team wrote something for later: Sprint 3");
    await expect(canvas.getByRole("link", { name: "Sprint 3" })).toHaveAttribute("href", "/me/teams/work/owls?sprint=3");
  },
};
/** Someone who was on the team can't read the notes about it, so nothing about them is there. */
export const ForATeacherWhoWasOnIt: Story = {
  render: () => <TeamView sprint={toRead(progress)} notes={null} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(STAR)).toBeVisible();
    await expect(within(canvasElement).queryByRole("region", { name: "Team notes" })).toBeNull();
  },
};
/** The staff of the track can open a finished one again. */
export const ForStaff: Story = {
  render: () => <TeamView sprint={toRead(finished, true)} notes={null} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Open Sprint 2 again" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/reopen-sprint", "POST", { teamId: "owls", sprint: 2 }]]));
  },
};
