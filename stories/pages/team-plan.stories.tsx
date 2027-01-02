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
import { NOW, STAR, URL, classes, ending, feature, features, finished, inTheWay, last, leftFrom, notes, planning, progress, repoOf, toRead } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const post = createFetchStub(() => jsonResponse({ ok: true }));
const late = createFetchStub(() => jsonResponse({ error: "conflict", message: "Someone else changed this since you opened the page. It shows the latest now." }, 409));
const signedOut = createFetchStub(() => jsonResponse({ error: "unauthorized", message: "Sign in first." }, 401));
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);
/** What the rows of a table say, without the names of its columns. */
const rowsOf = (canvas: ReturnType<typeof within>, name: string) => within(canvas.getByRole("table", { name })).getAllByRole("row").slice(1).map((row) => row.textContent);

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
    await expect(within(canvas.getByRole("navigation", { name: "Pages of Night Owls" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["This sprint", "Planning", "Backlog", "Standup", "People"]);
    await expect(canvas.getByText(/Is it still true\?/)).toBeVisible();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Plan the sprint" })).toHaveAttribute("href", "/me/team/planning?sprint=2");
    await expect(canvas.getByRole("link", { name: "Fill the roles" })).toHaveAttribute("href", "/me/team/planning/roles?sprint=2");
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
    await expect(canvas.getByRole("link", { name: "See if you're ready to start" })).toHaveAttribute("href", "/me/team/planning/start?sprint=2");
    await expect(canvas.getByText("2 features can't be done in time like this")).toBeVisible();
  },
};
/** Its first class was already, and it waits for one role. */
export const WaitingForARole: Story = {
  args: { teams: [{ ...planning, late: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("It starts as soon as every role has someone.")).toBeVisible();
  },
};
/** Issues that can't be done in time while the sprint is on. The start of the plan says it before. */
export const InTheWayWhileItRuns: Story = {
  args: { teams: [{ ...progress, waits: inTheWay }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^2 of 5 done\./)).toHaveTextContent("2 of 5 done. Three need someone: one is late, one is blocked, and one has nobody yet.");
    const [, blocked, open] = rowsOf(canvas, "Issues of this sprint");
    await expect(blocked).toMatch(/^Search by campus #7Waits for Send readings to the map of Day Larks, due the same day\. Talk to them\. Three ways out.*Blocked$/);
    await expect(open).toMatch(/Day Larks waits for it, for Readings by room\./);
    // Each is said once.
    await expect(canvas.queryByRole("group", { name: "Features in each other's way" })).toBeNull();
  },
};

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

/** Nobody plans it yet, so there's no form. It says when, and it has the roles someone picked and what someone wrote before. */
export const NextSprint: Story = {
  args: { teams: [{ ...planning, sprint: 3, sprints: [1, 2, 3], later: planning.later.slice(1), coming: { opens: classes[5]!.startsAt }, weeks: [7, 8], starts: classes[6]!.startsAt, ends: classes[7]!.startsAt, canStart: false, tryNow: null, open: { plan: false, retro: false }, work: comingWork }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You plan this sprint in class on Fri, Mar 12. Until then, ideas go in the Backlog.")).toBeVisible();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: "Goal" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^Start|^Save the plan/ })).toBeNull();
    // Roles that someone picked before stay, and nobody picks more yet.
    await expect(within(canvas.getByLabelText("Roles")).getAllByText("Ana Lima")).toHaveLength(2);
    await expect(canvas.queryByRole("combobox")).toBeNull();
  },
};
/** With the app's key they add an issue here, and otherwise on GitHub. */
export const AddsToTheBacklog: Story = {
  tags: ["!design-system"],
  args: { on: "backlog", teams: [{ ...planning, work: { ...planning.work!, backlog: [...planning.work!.backlog, { number: 41, title: "Broken link on the help page", url: "https://github.com/example-night-owls/study-map/issues/41", done: false, size: "small", note: null, kind: "bug" }] } }], adds: true, shares: true },
  play: async ({ canvasElement }) => {
    await expect(rowsOf(within(canvasElement), "Backlog").at(-1)).toBe("Broken link on the help page #41, bugSmall");
    await expect(within(canvasElement).getByRole("link", { name: "New issue" })).toHaveAttribute("href", "/me/team/backlog/new");
    // Another team has the same repo.
    await expect(within(canvasElement).getByRole("link", { name: "All teams" })).toHaveAttribute("href", "/me/team/backlog?show=all");
  },
};

/** Another team of the app took one. It's there until this team's next sprint starts. */
export const TakenByAnotherTeam: Story = {
  args: { on: "backlog", teams: [{ ...planning, taken: [{ number: 40, title: "Saved rooms", url: "https://github.com/example-night-owls/study-map/issues/40", by: "Early Birds", who: { names: ["noor-haddad"], more: false }, at: "2027-03-11T20:00:00.000Z" }] }], adds: true, shares: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(rowsOf(canvas, "Taken by another team")).toEqual(["Saved rooms #40Taken by Early Birdsnow with noor-haddadThu, Mar 11"]);
    await expect(canvas.getByText("One issue left your Backlog.")).toBeVisible();
    await expect(canvas.getByText(/Talk to whoever has it now\.$/)).toBeVisible();
  },
};

/** Nothing comes after the last sprint, so it doesn't promise one. */
export const TheBacklogAfterTheLastSprint: Story = {
  args: { teams: [{ ...finished, later: [], sprints: [1, finished.sprint] }], on: "backlog" },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^\d+ issues?\. The last sprint is over, so there's no next one to plan\./)).toBeVisible();
    await expect(canvas.queryByText(/for when you plan the next sprint/)).toBeNull();
  },
};

/** What's left comes first, and then one with a week that nobody plans yet. */
export const TheBacklog: Story = {
  args: { ...NextSprint.args, on: "backlog" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^9 issues, for when you plan the next sprint\./)).toBeVisible();
    await expect(rowsOf(canvas, "Backlog").slice(0, 3)).toEqual(["Quiet hours filter #3Left from Sprint 1No size", "Sign-in errors #5Left from Sprint 2No size", "Photos of a room #30No size"]);
  },
};

/** While it's on: the goal, who has which role, every issue once with what needs someone on top, and how much is left. */
export const InProgress: Story = {
  args: { teams: [progress], more: { projectUrl: "https://owls.example.com" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("In progress. You can finish it from an hour before class on Fri, Mar 12.")).toBeVisible();
    await expect(canvas.getByText(/^2 of 5 done\./)).toHaveTextContent("2 of 5 done. Two need someone: one is late and one has nobody yet.");
    await expect(rowsOf(canvas, "Issues of this sprint")).toEqual([
      "Sign-in errors #5Pull request #21: no review yet. Who can look today?Someone elseNo sizeFri, Mar 5Late", "Rooms by floor #9Nobody yetNo sizeFri, Mar 12Open", "Search by campus #7Someone elseLargeFri, Mar 12Open",
      "Search by name #4Someone elseSmallFri, Mar 5Done", "Subway directions #6Someone elseNo sizeFri, Mar 12Done",
    ]);
    await expect(within(canvas.getByRole("list", { name: "Not one of this sprint's issues" })).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Colors #22: a pull request that closes no issue. Draft."]);
    await expect(canvas.getByRole("link", { name: "Week 5" })).toHaveAttribute("href", `${URL}/milestone/5`);
    await expect(canvas.getByText("3 features left: 8 of 11 points. That's about 5 points behind the line.")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Points left at the end of each day" })).getAllByRole("listitem").length).toBeGreaterThan(5);
    // The plan and the standup have their own pages.
    await expect(canvas.getByRole("link", { name: "Change the plan or the roles" })).toHaveAttribute("href", "/me/team/planning?sprint=2");
    await expect(canvas.queryByText(/Ask at standup:/)).toBeNull();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^Start|^Finish/ })).toBeNull();
  },
};
/** Bugs, chores and docs are in the sprint, and the points left are only about features. */
export const WithABug: Story = {
  tags: ["!design-system"],
  args: { teams: [{ ...progress, work: { ...progress.work!, weeks: progress.work!.weeks.map((week, at) => (at === 0 ? { ...week, others: [{ ...week.features[0]!, number: 41, title: "Broken link on the help page", url: `${URL}/issues/41`, kind: "bug" }] } : week)) } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(rowsOf(canvas, "Issues of this sprint").filter((one) => one!.startsWith("Broken link on the help page #41, bug"))).toHaveLength(1);
    await expect(canvas.getByText("Only features count here. This sprint also has bugs, chores or docs.")).toBeVisible();
  },
};
const byWho = (work: NonNullable<OwnSprint["work"]>): OwnSprint["work"] => ({ ...work, weeks: work.weeks.map((week) => ({ ...week, features: week.features.map((one) => ({ ...one, who: one.nobody ? [] : one.number === 7 ? [{ member: "maya", name: "Maya Okafor" }, { member: "ben", name: "Ben Cole" }] : [{ member: "ana", name: "Ana Lima" }] })) })), also: work.also.map((one) => ({ ...one, by: { member: "maya", name: "Maya Okafor" } })) });
/** With who has each one, and who opened a pull request that's for none of them. */
export const WhoHasWhat: Story = {
  args: { teams: [{ ...progress, work: byWho(progress.work!) }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(rowsOf(canvas, "Issues of this sprint")[2]).toBe("Search by campus #7Maya Okafor and Ben ColeLargeFri, Mar 12Open");
    await expect(canvas.getByText(/closes no issue/)).toHaveTextContent("Colors #22: a pull request of Maya's that closes no issue. Draft.");
  },
};
/** One that's done can still have an open pull request. */
export const DoneWithAPull: Story = {
  tags: ["!design-system"],
  args: { teams: [{ ...progress, work: { ...progress.work!, also: [{ ...progress.work!.also[0]!, for: "done" }] } }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/for an issue that's done/)).toHaveTextContent("Colors #22: a pull request for an issue that's done. Draft.");
  },
};
/** Someone on two teams has one of them open, and the address says which. */
export const OnTwoTeams: Story = {
  args: { teams: [progress, { ...planning, id: "boats", name: "Paper Boats" }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/me/team?team=owls", "/me/team?team=boats"]);
    await expect(canvas.getByRole("link", { name: "Standup" })).toHaveAttribute("href", "/me/team/standup?team=owls");
    await expect(canvas.getByRole("link", { name: "Sprint 1" })).toHaveAttribute("href", "/me/team?sprint=1&team=owls");
    await expect(canvas.getByRole("link", { name: "Change the plan or the roles" })).toHaveAttribute("href", "/me/team/planning?sprint=2&team=owls");
  },
};

/** Around the last class: the retro is the last step, and then it locks. */
export const Finishing: Story = {
  args: { on: "finish", teams: [ending] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Goes back to the Backlog, 3 issues" })).toBeVisible();
    await expect(rowsOf(canvas, "Goes back to the Backlog")).toHaveLength(3);
    await expect(canvas.getByRole("heading", { name: "Done, 2 of 5 issues" })).toBeVisible();
    await expect(canvas.getByText("3 of 11 points.")).toBeVisible();
    await expect(canvas.getByText(/Without a size label it counts as medium\.$/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/3 issues aren't done/)).toBeVisible());
    await expect(dialog.getByText(/The retro is empty/)).toBeVisible();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Finish and lock it" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "POST", { teamId: "owls", sprint: 2, standIn: false, step: "finish", retro: { wentWell: "", change: "", tryNext: "" } }]]));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team?sprint=2&team=owls"));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** What they typed in the retro is saved with the same press, before it locks. */
export const FinishingWithTheRetro: Story = {
  tags: ["!design-system"],
  args: { on: "finish", teams: [ending] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/3 issues aren't done/)).toBeVisible());
    await expect(dialog.queryByText(/The retro is empty/)).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Save, finish and lock it" }));
    await waitFor(() => expect(sent().map(([, method, body]) => [method, (body as { step?: string }).step ?? null])).toEqual([["PUT", null], ["POST", "finish"]]));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team?sprint=2&team=owls"));
  },
};

/** They took out what was saved, so it asks about an empty retro again. */
export const FinishingWithoutTheRetro: Story = {
  tags: ["!design-system"],
  args: { on: "finish", teams: [{ ...ending, retro: { text: { wentWell: "Pairing", change: "", tryNext: "" }, at: "2027-03-19T12:00:00.000Z", by: "Ana Lima" }, before: [] }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByRole("textbox", { name: "What went well" }));
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/The retro is empty/)).toBeVisible());
  },
};

/** The last sprint's retro is in the homework, so there's none to write here and nothing that says it's empty. */
export const FinishingTheLastSprint: Story = {
  args: { on: "finish", teams: [last] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This sprint's retro is in your Week 12 homework, in the end of semester survey.")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Save the retro" })).toBeNull();
    await expect(canvas.getByText("It asks once more, and then locks the plan, the roles and the standup notes.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/^It locks the plan, the roles and the standup notes\./)).toBeVisible());
    await expect(dialog.queryByText(/retro/i)).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Finish and lock it" }));
    await waitFor(() => expect(sent().map(([, method, body]) => [method, (body as { step?: string }).step])).toEqual([["POST", "finish"]]));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team?sprint=5&team=owls"));
  },
};

/** From an hour before the last class, the team's page has the way there. */
export const ReadyToFinish: Story = {
  args: { teams: [ending] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("In progress. Look back with your team, and then finish it.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Finish the sprint" })).toHaveAttribute("href", "/me/team/finish?sprint=2");
    await expect(canvas.getByText("3 features weren't done by the last class: 8 of 11 points.")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

/** Everyone else on the team reads it, until they say that the TPM isn't there. */
export const FinishingWithoutTheTpm: Story = {
  args: { on: "finish", teams: [{ ...ending, tpm: { name: "Ben Cole", you: false } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Finish the sprint" })).toBeNull();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll do it" }));
    await expect(canvas.getByRole("button", { name: "Finish the sprint" })).toBeVisible();
  },
};

/** Nothing is left. */
export const FinishingEverything: Story = {
  args: { on: "finish", teams: [{ ...ending, work: ending.work && { ...ending.work, weeks: ending.work.weeks.map((week) => ({ ...week, features: week.features.filter(({ done }) => done) })) } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Done, 2 of 2 issues" })).toBeVisible();
    await expect(canvas.queryByText(/Goes back/)).toBeNull();
  },
};

/** The page opens an hour before the last class. */
export const TooEarlyToFinish: Story = {
  tags: ["!design-system"],
  args: { on: "finish", teams: [progress] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You can finish Sprint 2 from an hour before class on Fri, Mar 12.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Finish the sprint" })).toBeNull();
  },
};

/** A partner's team has nothing from GitHub, so it only has the retro. */
export const PartnersTeamFinishes: Story = {
  args: { on: "finish", teams: [{ ...ending, partner: true, work: null }] },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).not.toHaveTextContent(/GitHub|Backlog|[Mm]ilestone/);
  },
};

/** What didn't save stays in its boxes. */
export const ChangedMeanwhile: Story = {
  args: { on: "finish", teams: [ending] },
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
  args: { on: "finish", teams: [ending] },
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
function Newer({ teams, next, ...page }: Pick<Parameters<typeof OwnPlanView>[0], "frame" | "teams" | "on"> & { next: OwnSprint }) {
  const [now, setNow] = useState(teams);
  return (
    <>
      <button type="button" onClick={() => setNow([next])}>The page gets newer</button>
      <OwnPlanView {...page} teams={now} />
    </>
  );
}

/** Typed words aren't lost: not when a teammate saves first, not by finishing the sprint, and not by leaving without a question. */
export const TypedAndNotSaved: Story = {
  args: { on: "finish", teams: [ending] },
  render: ({ frame, teams, on }) => <Newer frame={frame} teams={teams} on={on} next={{ ...ending, retro: theirs }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getAllByRole("link", { name: "Your team" })[0]!);
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    await userEvent.click(canvas.getByRole("button", { name: "Finish the sprint" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/^It saves the retro you typed, and then locks/)).toBeVisible());
    await expect(dialog.getByRole("button", { name: "Save, finish and lock it" })).toBeVisible();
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

/** A teammate finished the sprint while someone typed. Their words stay on the page, to copy. */
export const FinishedWhileTyping: Story = {
  args: { on: "finish", teams: [ending] },
  render: ({ frame, teams, on }) => <Newer frame={frame} teams={teams} on={on} next={finished} />,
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
  args: { on: "standup", teams: [{ ...planning, notes, standup: progress.standup }] },
  render: function Render({ frame, teams, on }) {
    const [now, setNow] = useState(teams);
    return (
      <>
        <button type="button" onClick={() => setNow([ending])}>The sprint starts</button>
        <button type="button" onClick={() => setNow([{ ...finished, standup: lockedNotes }])}>Someone finishes it</button>
        <OwnPlanView frame={frame} teams={now} on={on} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = () => canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.type(box(), "The search page");
    await userEvent.click(canvas.getByRole("button", { name: "The sprint starts" }));
    await expect(box()).toHaveValue("The search page");
    // A teammate finishes it, and that locks them.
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

/** Nothing can change. What was done and what wasn't stays. */
export const Finished: Story = {
  args: { teams: [finished] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ana Lima finished it on March 12, with 2 of 5 features done. Left: #5, #7, and #9.")).toBeVisible();
    await expect(canvas.getByText("Pairing on search.")).toBeVisible();
    for (const role of ["textbox", "combobox"] as const) await expect(canvas.queryByRole(role)).toBeNull();
    await expect(canvas.getAllByRole("button").map((button) => button.textContent)).toEqual(["Change the North Star"]);
    await expect(rowsOf(canvas, "Issues of this sprint")).toHaveLength(5);
    await expect(canvas.queryByText(/need someone/)).toBeNull();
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
/** In a repo with other teams, an issue is the team's by its label. */
export const InASharedRepo: Story = {
  args: { teams: [ending], more: { repoLabels: ["module: map"] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Something missing\?/)).toHaveTextContent("Your team shares its repo, so a feature needs your team's label module: map too.");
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
