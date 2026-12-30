import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { OwnPlanView, PlanToReadView } from "../../app/me/team/plan/plan-view";
import type { DashboardPages } from "../../lib/dashboard/pages";
import { planOf, weekWork } from "../../lib/team-plan/plan";
import type { OwnPlan } from "../../lib/team-plan/service";
import type { RepoWork } from "../../lib/team-badges/milestones";

const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];
const URL = "https://github.com/example-night-owls/study-map";
const day = (number: number) => new Date(Date.UTC(2027, 1, 12 + number, 20));
/** Class every Friday, Week 3 on February 19. */
const classes = Array.from({ length: 13 }, (_, at) => ({ week: at + 1, startsAt: day((at - 1) * 7) }));
const NOW = day(24);

const feature = (number: number, title: string, week: number | null, closed: Date | null = null) => ({ number, title, url: `${URL}/issues/${number}`, done: closed !== null, week, opened: day(-3), closed });
const features = [feature(1, "The map", 3, day(6)), feature(2, "Real spots on the map", 4, day(13)), feature(3, "Quiet hours filter", 4), feature(4, "Search by name", 5, day(20)), feature(5, "Sign-in errors", 6), feature(6, "Subway directions", 6, day(23)), feature(7, "Search by campus", 7), feature(8, "Photos of a room", null)];
const plans: RepoWork["plans"] = new Map([3, 4, 5, 6, 7].map((week) => [week, { url: `${URL}/milestone/${week}`, features: features.filter((one) => one.week === week).map((one) => ({ ...one, assigneeIds: [] })), unseen: week === 7 }]));
const pull = (number: number, title: string, more = {}) => ({ number, title, url: `${URL}/pull/${number}`, draft: false, reviewed: false, approved: false, closed: null as Date | null, merged: false, ...more });
const repo: RepoWork = { url: URL, plans, features, issues: [], reviews: [], pulls: [pull(21, "Sign-in errors in plain words"), pull(22, "Campus search", { draft: true }), pull(23, "Colors", { reviewed: true }), pull(20, "Subway lines", { closed: day(23), merged: true, reviewed: true })] };
const owls: OwnPlan = { id: "owls", name: "Night Owls", cohort: "C12, Spring", repo: true, plan: planOf(repo, classes, NOW), weeks: [6, 5, 4, 3, 2, 1], week: 6, work: weekWork(repo, classes, 6), standup: null };

const meta = {
  title: "Pages/Team plan",
  component: OwnPlanView,
  args: { frame: { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/team" }, tab: "milestones", teams: [owls] },
  parameters: { pathname: "/me/team/plan" },
} satisfies Meta<typeof OwnPlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What needs something comes first: a late one, the next class, and a feature without a week. */
export const ByMilestone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Ask at standup: What does #3 need to work by Friday/)).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Week 4" })).getByText("Late")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Week 6" })).getByText("Next class")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Needs a due week" })).getByRole("link", { name: /Photos of a room/ })).toBeVisible();
    const waiting = within(canvas.getByRole("list", { name: "Open pull requests" }));
    for (const why of ["No review yet", "Draft", "Reviewed, and not approved yet"]) await expect(waiting.getByText(why)).toBeVisible();
    // Weeks that are finished are folded.
    await expect(canvas.getByRole("region", { name: "Week 3" })).not.toBeVisible();
    await userEvent.click(canvas.getByText("2 finished weeks"));
    await expect(canvas.getByRole("region", { name: "Week 3" })).toBeVisible();
  },
};

/** Everything we know of in Week 3 is done, and GitHub has more in it, so it isn't folded as finished. */
export const MoreThanWeCanSee: Story = {
  args: { teams: [{ ...owls, plan: planOf({ ...repo, plans: new Map([...plans, [3, { ...plans.get(3)!, unseen: true }]]) }, classes, NOW) }] },
  play: async ({ canvasElement }) => {
    await expect(within(within(canvasElement).getByRole("region", { name: "Week 3" })).getByText(/^GitHub has more in this milestone/)).toBeVisible();
  },
};

export const ByWeek: Story = {
  args: { tab: "weeks" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Week 6" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvas.getByRole("list", { name: "Merged in this week" })).getByRole("link", { name: /Subway lines/ })).toBeVisible();
  },
};

export const NothingPlanned: Story = { args: { teams: [{ ...owls, plan: planOf({ ...repo, plans: new Map(), features: [], pulls: [] }, classes, NOW) }] } };
export const WithoutTheApp: Story = { args: { teams: [{ ...owls, plan: null, work: null }] } };
export const AfterTheLastClass: Story = { args: { teams: [{ ...owls, plan: planOf(repo, classes, day(120)) }] } };

const read = { did: "The map.", next: "Search.", inTheWay: "", at: "2027-03-12T20:10:00.000Z", by: "Ana Lima" };
/** For a TA, an instructor or staff. They can't write anything here. */
export const ForATeacher: Story = {
  render: ({ frame }) => <PlanToReadView frame={frame} tab="weeks" team={{ ...owls, stoodUp: true, people: [{ name: "Ana Lima", standup: { note: read, own: null } }, { name: "Ben Cole", standup: { note: null, own: null } }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not filled in")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};
