import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { Timeline } from "../../components/team-plan/timeline";
import type { Timeline as Data, TimelineFeature } from "../../lib/team-plan/timeline";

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
const of = ({ id, title, url, due }: TimelineFeature, team: string) => ({ id, title, url, due, team, teamId: team });
const timeline: Data = {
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

/** The teams of one app, on a team's own page, and the teams of a section on This week. */
const meta = {
  title: "Pages/Timeline",
  component: Timeline,
  parameters: { layout: "padded" },
  args: { id: "timeline", data: timeline, span: "near" },
  decorators: [(Story) => (<main><h1 className="mb-6 font-heading text-2xl font-semibold">Timeline</h1><Story /></main>)],
} satisfies Meta<typeof Timeline>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What's late and holds something up comes first. The chart is only to look at, so everything in it is in words too. */
export const SharedProject: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const waits = within(canvas.getByRole("region", { name: "What waits for what" })).getAllByRole("listitem");
    await expect(waits[0]).toHaveTextContent("Send readings to the map can't start until Night Owls finishes Quiet hours filter. That's late: it was due Feb 26.")
    await expect(waits[1]).toHaveTextContent("Search by campus can't start until Day Larks finishes Send readings to the map, and both are due Mar 12.");
    await expect(waits[2]).toHaveTextContent("Search by campus (Night Owls) waits for something in the private repo of Alley Cats.");
    await userEvent.click(canvas.getByText("Every team's features, in words"));
    await expect(within(canvas.getByRole("table", { name: "Features of Night Owls" })).getAllByRole("row")).toHaveLength(5);
    await expect(canvas.getByText("1 of 4 features done, 1 late. 1 more without a week.")).toBeVisible();
  },
};
export const WholeSemester: Story = { args: { span: "all" } };
export const NothingWaits: Story = { args: { data: { ...timeline, waits: [] } } };
export const BeforeAnyClass: Story = { args: { data: { sprints: [], now, waits: [], teams: timeline.teams.map((team) => ({ ...team, features: [] })) } } };
