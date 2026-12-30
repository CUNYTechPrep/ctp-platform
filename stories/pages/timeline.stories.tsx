import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { SharedTimelineView } from "../../app/me/team/timeline/shared-timeline-view";
import { TeamsTimelineView } from "../../app/me/teams/timeline/teams-timeline-view";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { PlaceTimeline, SharedTimeline } from "../../lib/team-plan/load-timeline";
import type { Timeline, TimelineFeature } from "../../lib/team-plan/timeline";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const day = (number: number) => new Date(Date.UTC(2027, 1, 12 + number, 20));
const sprints = [1, 2, 3, 4, 5].map((sprint) => ({ sprint, from: day((sprint - 1) * 14), until: day(sprint * 14) }));
const now = day(18);
const feature = (repo: string, number: number, title: string, week: number, state: TimelineFeature["state"]): TimelineFeature => ({
  id: `${repo}#${number}`, number, title, url: `https://github.com/example/${repo}/issues/${number}`, week, state, due: day((week - 2) * 7), from: day(Math.floor((week - 3) / 2) * 14),
});
const quiet = feature("map", 3, "Quiet hours filter", 4, "late");
const search = feature("map", 7, "Search by campus", 6, "open");
const readings = feature("meter", 2, "Send readings to the map", 6, "open");
const measure = feature("meter", 1, "Measure for ten seconds, also when the phone is locked", 4, "late");
const of = ({ id, title, url, due }: TimelineFeature, team: string) => ({ id, title, url, due, team });
const timeline: Timeline = {
  sprints,
  now,
  teams: [
    { id: "owls", name: "Night Owls", is: "shown", unplaced: 1, features: [feature("map", 1, "Save a favorite spot", 3, "done"), quiet, search, feature("map", 9, "Rooms by floor", 8, "open")] },
    { id: "larks", name: "Day Larks", is: "shown", unplaced: 0, features: [measure, readings] },
    { id: "cats", name: "Alley Cats", is: "private", unplaced: 0, features: [] },
    { id: "boats", name: "Paper Boats", is: "none", unplaced: 0, features: [] },
  ],
  waits: [
    { blocked: of(search, "Night Owls"), by: { is: "feature", state: "open", ...of(readings, "Day Larks") } },
    { blocked: of(search, "Night Owls"), by: { is: "hidden", team: "Alley Cats" } },
    { blocked: of(readings, "Day Larks"), by: { is: "feature", state: "late", ...of(quiet, "Night Owls") } },
  ],
};
const shared: SharedTimeline = { team: "Night Owls", name: "Quiet Campus", about: "A map of quiet places, with the noise that phones measure there.", timeline };
const place = { id: "spring", name: "C12, Spring, Web dev" } as PlaceTimeline["place"];
const sections = [{ id: "fri", name: "Friday 3:00 PM" }, { id: "tue", name: "Tuesday 6:30 PM" }];

const meta = {
  title: "Pages/Timeline",
  component: SharedTimelineView,
  parameters: { layout: "fullscreen" },
  args: { frame: { pages, current: "/me/team" }, shared: [shared], span: "near" },
} satisfies Meta<typeof SharedTimelineView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What's late and holds something up comes first. The chart is only to look at, so everything in it is in words too. */
export const SharedProject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const waits = within(canvas.getByRole("region", { name: "What waits for what" })).getAllByRole("listitem");
    await expect(waits[0]).toHaveTextContent("Send readings to the map (Day Larks) waits for Quiet hours filter (Night Owls). That's late: it was due Feb 26.");
    await expect(waits[2]).toHaveTextContent("Search by campus (Night Owls) waits for something in the private repo of Alley Cats.");
    await userEvent.click(canvas.getByText("Every team's features, in words"));
    await expect(within(canvas.getByRole("table", { name: "Features of Night Owls" })).getAllByRole("row")).toHaveLength(5);
    await expect(canvas.getByText("1 of 4 features done, 1 late. 1 more without a week.")).toBeVisible();
  },
};
export const WholeSemester: Story = { args: { span: "all" } };
export const NothingWaits: Story = { args: { shared: [{ ...shared, timeline: { ...timeline, waits: [] } }] } };
export const TwoProjects: Story = { args: { shared: [shared, { ...shared, team: "Badge Makers", name: "CTP Platform", about: "The program's own platform." }] } };
export const BeforeAnyClass: Story = { args: { shared: [{ ...shared, timeline: { sprints: [], now, waits: [], teams: timeline.teams.map((team) => ({ ...team, features: [] })) } }] } };

export const ForATeacher: Story = {
  render: () => <TeamsTimelineView frame={{ pages, current: "/me/teams" }} places={[place]} of={{ place, sections, section: "fri", timeline }} span="near" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Friday 3:00 PM" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "The whole semester" })).toHaveAttribute("href", "/me/teams/timeline?board=spring&section=fri&show=all");
  },
};
export const ForATeacherWithoutTeams: Story = { render: () => <TeamsTimelineView frame={{ pages, current: "/me/teams" }} places={[place]} of={{ place, sections: [], section: null, timeline: { sprints: [], now, teams: [], waits: [] } }} span="near" /> };
