import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { AnySprintPage } from "../../app/me/sprint/teams/any-sprint-view";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { BoardIssue, SprintBoard } from "../../lib/team-plan/sprints";
import { planning, progress, toRead } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/sprint/teams", title: "Every team" }, { url: "/me/team", title: "Your team" }];
const day = (date: string) => new Date(`2027-${date}T20:00:00Z`);
const issue = (number: number, title: string, more: Partial<BoardIssue> = {}): BoardIssue => ({ number, title, url: `https://github.com/example-day-larks/noise-meter/issues/${number}`, kind: null, week: 5, due: day("03-05"), done: false, who: ["Theo Park"], ...more });
const larks: SprintBoard = {
  id: "larks", name: "Day Larks", project: "Phones that measure how loud a room is", cohort: "C12, Spring", sprints: [1, 2], sprint: 2, opens: { now: 2, plan: 2 }, weeks: [5, 6], stage: "progress", coming: false,
  goal: "Anyone can see how loud a room is, without opening the app.",
  roles: [{ id: "TPM", name: "TPM", holder: "Theo Park" }, { id: "DEVOPS", name: "DevOps", holder: "Iris Stone" }, { id: "SECURITY", name: "Security", holder: "Omar Reyes" }, { id: "PLATFORM", name: "Platform", holder: null }],
  issues: [issue(11, "Show the level as a number, and what it's like in words"), issue(14, "The meter stops when the screen locks", { kind: "bug", who: [] }), issue(12, "A widget for the home screen", { week: 6, due: day("03-12"), who: ["Iris Stone", "Omar Reyes"] }), issue(9, "Measure in the background", { done: true, who: ["Omar Reyes"] })],
  isPrivate: false,
};
const teams = [{ id: "owls", name: "Night Owls", yours: true }, { id: "larks", name: "Day Larks", yours: false }, { id: "rooftop", name: "Rooftop Signals", yours: false }];

const meta = {
  title: "Pages/Any sprint",
  component: AnySprintPage,
  args: { frame: { pages, current: "/me/sprint/teams" }, teams, open: { board: larks }, own: { team: null, shares: false } },
  parameters: { pathname: "/me/sprint/teams" },
} satisfies Meta<typeof AnySprintPage>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What a fellow sees of another team: the goal, the roles and the issues. */
export const OfAnotherTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tabs = within(canvas.getByRole("navigation", { name: "Pages of the sprint" }));
    await expect(tabs.getByRole("link", { name: "Every team" })).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/me/sprint?sprint=2");
    // The sprint is for every page in the row, and the team only for this one.
    await expect(canvas.getAllByRole("navigation").map((nav) => nav.getAttribute("aria-label"))).toEqual(["Sprints", "Pages of the sprint", "Teams"]);
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["Night Owls (yours)", "Day Larks", "Rooftop Signals"]);
    await expect(within(canvas.getByRole("navigation", { name: "Sprints" })).getByRole("link", { name: "Sprint 1" })).toHaveAttribute("href", "/me/sprint/teams?sprint=1&team=larks");
    await expect(canvas.getByText("Anyone can see how loud a room is, without opening the app.")).toBeVisible();
    await expect(canvas.getByLabelText("Roles")).toHaveTextContent("TPMTheo ParkDevOpsIris StoneSecurityOmar ReyesPlatformNobody now");
    await expect(canvas.getByRole("heading", { level: 1, name: "Sprint of Day Larks" })).toBeVisible();
    await expect(canvas.getByText("1 of 4 done.")).toBeVisible();
    const rows = within(canvas.getByRole("table", { name: "Issues of this sprint" })).getAllByRole("row").slice(1);
    await expect(rows.map((row) => within(row).getAllByRole("cell").map(({ textContent }) => textContent))).toEqual([["Theo Park", "Fri, Mar 5", "Open"], ["Nobody yet", "Fri, Mar 5", "Open"], ["Iris Stone and Omar Reyes", "Fri, Mar 12", "Open"], ["Omar Reyes", "Fri, Mar 5", "Done"]]);
    for (const name of [/Standup notes/, /Retro/, /Points/, /Backlog/]) await expect(canvas.queryByRole("heading", { name })).toBeNull();
    for (const role of ["button", "textbox", "combobox"] as const) await expect(canvas.queryByRole(role)).toBeNull();
  },
};

/** Their own team opens first, the way others see it. */
export const OfYourOwnTeam: Story = {
  args: { open: { board: { ...larks, id: "owls", name: "Night Owls", stage: "plan", goal: "" } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("This is what other teams see of your sprint.")).toBeVisible();
    await expect(canvas.getByText("The team is still planning it.")).toBeVisible();
    await expect(canvas.getByText("No goal is written down.")).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 1, name: "Sprint" })).toBeVisible();
    await expect(canvas.getByLabelText("Roles")).toHaveTextContent("PlatformNobody yet");
  },
};

export const OfATeamWithAPrivateRepo: Story = {
  args: { open: { board: { ...larks, issues: null, isPrivate: true } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Their repo is private, so their issues stay with the team.")).toBeVisible();
    await expect(canvas.queryByRole("table")).toBeNull();
  },
};

/** For a TA or an instructor: everything about the sprint, and nothing to press. They have no pages of their own team. */
export const ForWhoeverTeaches: Story = {
  args: { frame: { pages: [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint/teams", title: "Every team" }], current: "/me/sprint/teams" }, own: null, teams: teams.map((team) => ({ ...team, yours: false })), open: { whole: toRead(progress), issues: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("navigation", { name: "Pages of the sprint" })).toBeNull();
    await expect(canvas.getAllByRole("navigation").map((nav) => nav.getAttribute("aria-label"))).toEqual(["Teams", "Sprints"]);
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getByRole("link", { name: "Night Owls" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvas.getByRole("navigation", { name: "Sprints" })).getByRole("link", { name: "Sprint 1" })).toHaveAttribute("href", "/me/sprint/teams?sprint=1&team=owls");
    await expect(canvas.getByRole("heading", { name: /^Standup notes/ })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Points left" })).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 1, name: "Sprint of Night Owls" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Notes about Night Owls" })).toHaveAttribute("href", "/me/teams/work/owls");
    for (const role of ["button", "textbox", "combobox"] as const) await expect(canvas.queryByRole(role)).toBeNull();
  },
};

/** While the team plans, whoever teaches has the list of issues too. */
export const PlanForWhoeverTeaches: Story = {
  args: { ...ForWhoeverTeaches.args, open: { whole: { ...toRead(planning), notesHere: false }, issues: larks.issues } },
  play: async ({ canvas }) => {
    await expect(within(canvas.getByRole("table", { name: "Issues of this sprint" })).getAllByRole("row")).toHaveLength(5);
    await expect(canvas.queryByRole("link", { name: /^Notes about/ })).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** The link had a team that has no sprint here. It doesn't say why. */
export const OfATeamThatIsNotHere: Story = {
  args: { missing: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("There's no sprint here for the team in that link, so this is the one of Day Larks.")).toBeVisible();
    // Another team opens on the same sprint.
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getByRole("link", { name: "Rooftop Signals" }).getAttribute("href")).toMatch(/[?&]sprint=2/);
  },
};

export const NoTeamsYet: Story = {
  args: { teams: [], open: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "No team plans here yet" })).toBeVisible();
  },
};
