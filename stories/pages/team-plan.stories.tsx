import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { TeamView } from "../../app/me/teams/work/[team]/team-view";
import { OwnPlanView } from "../own-plan-view";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import { sprintWork } from "../../lib/team-plan/sprint";
import type { OwnSprint } from "../../lib/team-plan/sprints";
import { AT, NOW, STAR, URL, classes, day, ending, feature, features, finished, inTheWay, leftFrom, notes, planning, progress, repoOf, toRead } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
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

/** Before it starts: the goal, the roles, what holds it back, and the way to the plan. */
export const Planning: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("navigation", { name: "Sprints" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["Sprint 1", "Sprint 2"]);
    await expect(stages(canvas).map((stop) => stop.getAttribute("aria-current"))).toEqual(["step", null, null]);
    await expect(canvas.getByText(/Is it still true\?/)).toBeVisible();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Plan the sprint" })).toHaveAttribute("href", "/me/team/plan?sprint=2");
    await expect(canvas.getByRole("link", { name: "Fill the roles" })).toHaveAttribute("href", "/me/team/plan/roles?sprint=2");
    await expect(canvas.getByText("Platform is empty, so the sprint can't start yet.")).toBeVisible();
    await expect(canvas.getByText(/^It starts by itself at class on .*, once every role has someone\.$/)).toBeVisible();
    // Nothing of the plan is written here.
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("combobox")).toBeNull();
  },
};
/** Every role has someone, and one person sits out. */
export const PlanningWithTheRoles: Story = {
  args: { teams: [{ ...planning, needs: null, roles: planning.roles.map((role) => ({ ...role, holder: role.holder ?? { member: "maya", name: "Maya Okafor" } })), out: [{ id: "SITS_OUT", holder: { member: "ben", name: "Ben Cole" }, byItself: true, not: [] }], waits: inTheWay }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByLabelText("Roles")).getByText("Sitting out")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Go to the start" })).toHaveAttribute("href", "/me/team/plan/start?sprint=2");
    await expect(canvas.getByText("2 features can't be done in time like this")).toBeVisible();
  },
};
/** Its first class was already, and it waits for one role. */
export const WaitingForARole: Story = {
  args: { teams: [{ ...planning, late: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("It starts as soon as every role has someone.")).toBeVisible();
    await expect(stages(canvas)[1]).toHaveTextContent("In progressOnce every role has someone");
  },
};
/** Features that can't be done in time while the sprint is on. The start of the plan says it before. */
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
    await expect(canvas.getByRole("link", { name: "Plan the sprint" })).toBeVisible();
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

const [LATER, ...MORE] = ["Photos of a room", "Dark map", "Save a favorite spot", "Hours on holidays", "A list next to the map", "Walking time", "Share a spot"].map((title, at) => feature(30 + at, title, at === 0 ? 9 : null));
const comingWork = sprintWork(repoOf([...features.slice(0, 6), LATER!, ...MORE]), [7, 8], classes, NOW, { upTo: 6, leftFrom });

/** Nobody plans it yet, so there's no form. It says when, and it has the roles someone picked, what someone wrote before, and the Backlog. */
export const NextSprint: Story = {
  args: { teams: [{ ...planning, sprint: 3, sprints: [1, 2, 3], later: planning.later.slice(1), coming: { opens: classes[5]!.startsAt }, weeks: [7, 8], starts: classes[6]!.startsAt, ends: classes[7]!.startsAt, canStart: false, tryNow: null, open: { plan: false, retro: false }, work: comingWork }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You plan this sprint in class on Fri, Mar 12. Until then, ideas go in the Backlog.")).toBeVisible();
    await expect(stages(canvas).map((stop) => stop.getAttribute("aria-current"))).toEqual([null, null, null]);
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: "Goal" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^Start|^Save the plan/ })).toBeNull();
    // Roles that someone picked before stay, and nobody picks more yet.
    await expect(within(canvas.getByLabelText("Roles")).getAllByText("Ana Lima")).toHaveLength(2);
    await expect(canvas.queryByRole("combobox")).toBeNull();
    // What's left comes first, and then one with a week that nobody plans yet. The rest of a long list opens.
    await expect(within(canvas.getByRole("list", { name: "Backlog" })).getAllByRole("listitem").slice(0, 3).map((row) => row.textContent)).toEqual(["Quiet hours filter #3Left from Sprint 1", "Sign-in errors #5Left from Sprint 2", "Photos of a room #30"]);
    await userEvent.click(canvas.getByText("Show the 4 others"));
    await expect(within(canvas.getByRole("list", { name: "The rest of the Backlog" })).getAllByRole("listitem")).toHaveLength(4);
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
    // The plan has its own pages.
    await expect(canvas.getByRole("link", { name: "Change the plan or the roles" })).toHaveAttribute("href", "/me/team/plan?sprint=2");
    await expect(canvas.queryByRole("textbox", { name: "Goal" })).toBeNull();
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

export const PartnersTeamPlans: Story = {
  args: { teams: [{ ...planning, partner: true, work: null }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Plan the sprint" })).toBeVisible();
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
