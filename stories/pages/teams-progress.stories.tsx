import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { TeamView } from "@/app/me/team/team-view";
import { BoardView } from "@/app/me/teams/board-view";
import { RecapView } from "@/app/me/teams/recap/recap-view";
import type { DashboardPages } from "@/lib/dashboard/pages";
import { topTeams, type EarnedBadge } from "@/lib/team-badges/board";
import type { BoardTeam, TeamBoard, TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";

const meta = { title: "Pages/TeamProgress", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];
const frame = { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages };
const earned = (milestones: number[], homework: number[]): EarnedBadge[] => [...milestones.map((week) => ({ badge: "MILESTONE", week })), ...homework.map((week) => ({ badge: "HOMEWORK", week }))];
const person = (name: string, done: boolean | null, more = {}) => ({ name, profile: null, image: null, you: false, done, ...more });

const owls: TeamProgress = {
  id: "owls", name: "Night Owls", project: "A map of quiet places to study at night", projectUrl: "https://owls.example.com", repoUrl: null, cohort: "C12, Spring", track: "WEB_DEV", week: 6, streak: 3, badges: earned([3, 4, 5], [3, 4, 5]),
  people: [person("Ana Lima", true, { profile: "/people/ana" }), person("Ben Cole", false), person("Maya Okafor", true, { you: true }), person("Omar Haddad", true)],
};

export const YourTeam: Story = {
  render: () => <TeamView frame={{ ...frame, current: "/me/team" }} teams={[owls]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Night Owls" })).toBeVisible();
    await expect(canvas.getByText("3 of 4 complete.")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Week 6 homework of Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["ALAna LimaComplete", "BCBen ColeNot yet", "MOMaya Okafor (you)Complete", "OHOmar HaddadComplete"]);
    await expect(canvas.getByText(/gets the Week 6 homework badge when everyone is complete\. Someone might need a hand/)).toBeVisible();
    await expect(canvas.getByText("3 weeks in a row")).toBeVisible();
    // One picture for every week, with the week in words.
    const milestones = within(canvas.getByRole("list", { name: "Milestones of Night Owls" }));
    await expect(milestones.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 3", "Week 4", "Week 5"]);
    await expect(new Set(milestones.getAllByRole("img", { name: "Milestone badge" }).map((img) => img.getAttribute("src")))).toEqual(new Set(["/badges/milestone.webp"]));
  },
};

export const EveryoneIsIn: Story = {
  render: () => <TeamView frame={{ ...frame, current: "/me/team" }} teams={[{ ...owls, streak: 4, badges: earned([3, 4, 5], [3, 4, 5, 6]), people: owls.people.map((one) => ({ ...one, done: true })) }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("The team has the Week 6 homework badge.")).toBeVisible();
    await expect(canvas.queryByText(/need a hand/)).toBeNull();
  },
};

/** Someone on two teams, one of them new. */
export const TwoTeams: Story = {
  render: () => <TeamView frame={{ ...frame, current: "/me/team" }} teams={[owls, { ...owls, id: "boats", name: "Paper Boats", badges: [], streak: 0, people: [person("Maya Okafor", null, { you: true })] }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your teams" })).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Paper Boats" })).getByText(/^None yet/)).toBeVisible();
  },
};

const team = (name: string, project: string, badges: EarnedBadge[], more = {}): BoardTeam => ({ id: name.toLowerCase().replace(" ", "-"), name, project, yours: false, badges, streak: 0, ...more });
const teams = [
  team("Corner Store", "Stock lists for small shops", earned([3, 5], [3, 4, 6])),
  team("Late Edition", "A campus paper that fits on a phone", earned([3, 4, 5], [5, 6]), { streak: 2 }),
  team("Night Owls", "A map of quiet places to study at night", earned([3, 4, 5, 6], [3, 4, 5, 6]), { streak: 4, yours: true }),
  team("Rooftop Signals", "Which campus Wi-Fi works where", earned([3, 4, 5, 6], [4, 5, 6]), { streak: 3 }),
  team("Side Door", "Which building entrances are step-free", []),
];
const place = { id: "c12.WEB_DEV", semesterId: "c12", track: "WEB_DEV" as const, name: "C12, Spring, Web dev" };
const weeks = [5, 6];
const moved = (name: string, level: string, on: string) => ({ name, image: null, profile: `/people/${name.split(" ")[0]!.toLowerCase()}`, level, picture: `/badges/${level.toLowerCase()}.webp`, team: on });
const board: TeamBoard = { place, set: TEAM_BADGES.WEB_DEV!, sprints: [1, 2, 3], sprint: 2, weeks, running: false, top: topTeams(teams, weeks), movedUp: [moved("Ana Lima", "FE2", "Night Owls"), moved("Gus Hale", "FE3", "Corner Store")], teams };

export const EveryTeam: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place]} board={board} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const top = within(canvas.getByRole("list", { name: "Top teams" }));
    await expect(top.getAllByText(/^\d badges?$/).map(({ textContent }) => textContent)).toEqual(["4 badges", "4 badges", "3 badges"]);
    await expect(within(canvas.getByRole("list", { name: "Moved up" })).getByRole("img", { name: "FE2 badge" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Show on a projector" })).toHaveAttribute("href", "/me/teams/recap?board=c12.WEB_DEV&sprint=2");
    await expect(within(canvas.getByRole("navigation", { name: "Sprint" })).getByRole("link", { name: "Sprint 2" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvas.getByRole("article", { name: "Side Door" })).getByText("No badges yet.")).toBeVisible();
  },
};

/** Before the first sprint. Nobody moved up, and the page doesn't say so. */
export const BeforeTheFirstSprint: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place, { ...place, id: "c13.WEB_DEV", name: "C13, Spring, Web dev" }]} board={{ ...board, sprints: [], sprint: 0, weeks: [], top: [], movedUp: [], teams: [] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No teams yet" })).toBeVisible();
    await expect(canvas.queryByText(/moved up/i)).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Show on a projector" })).toBeNull();
    await expect(within(canvas.getByRole("navigation", { name: "Cohort and track" })).getAllByRole("link")).toHaveLength(2);
  },
};

export const Recap: Story = {
  render: () => <RecapView board={board} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Sprint 2 recap" })).toBeVisible();
    await expect(canvas.getAllByRole("img", { name: /^FE\d badge$/ }).map((img) => img.getAttribute("alt"))).toEqual(["FE2 badge", "FE3 badge"]);
    await expect(canvas.queryByText(/FE\d/)).toBeNull();
    // A team without a badge in this sprint isn't named.
    await expect(canvas.queryByText("Side Door")).toBeNull();
  },
};
