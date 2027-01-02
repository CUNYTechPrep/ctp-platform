import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { OthersPage, PeoplePage, type TeamPageProps } from "@/app/me/team/team-view";
import { BoardView } from "@/app/me/teams/board-view";
import { RecapView } from "@/app/me/teams/recap/recap-view";
import type { DashboardPages } from "@/lib/dashboard/pages";
import { badgesIn, type EarnedBadge } from "@/lib/team-badges/board";
import type { BoardTeam, TeamBoard, TeamProgress } from "@/lib/team-badges/service";
import { TEAM_BADGES } from "@/lib/team-badges/sets";
import type { LinkedGroup, LinkedTeam } from "@/lib/teams/linked-work";

const meta = { title: "Pages/TeamProgress", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const frame = { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages };
const earned = (milestones: number[], homework: number[]): EarnedBadge[] => [...milestones.map((week) => ({ badge: "MILESTONE", week })), ...homework.map((week) => ({ badge: "HOMEWORK", week }))];
const person = (name: string, done: boolean | null, more = {}) => ({ name, profile: null, image: null, you: false, done, roles: [] as string[], ...more });

const owls: TeamProgress = {
  id: "owls", name: "Night Owls", noProject: false, plansHere: true, onGitHub: true, project: "A map of quiet places to study at night", projectUrl: "https://owls.example.com", repoUrl: null, cohort: "C12, Spring", track: "WEB_DEV", week: 6, streak: 3, badges: earned([3, 4, 5], [3, 4, 5]), milestone: null, app: null, help: [],
  people: [person("Ana Lima", true, { profile: "/people/ana" }), person("Ben Cole", false, { roles: ["TPM", "Security"] }), person("Maya Okafor", true, { you: true }), person("Omar Haddad", true, { roles: ["Platform"] })],
};

/** What every page of the team gets. */
const own = (team: TeamProgress, teams: TeamPageProps["teams"] = [team]): TeamPageProps => ({ frame: { ...frame, current: "/me/team" }, team, teams });

const url = (path: string) => `https://github.com/example-night-owls/study-map/${path}`;
const feature = (number: number, title: string, people: string[], done: boolean) => ({ number, title, url: url(`issues/${number}`), people, done });
const milestone: NonNullable<TeamProgress["milestone"]> = {
  week: 6, due: new Date("2027-03-12T20:00:00Z"), url: url("milestone/6"), unseen: false, behind: null, ahead: [{ week: 7, url: url("milestone/7"), features: 2 }, { week: 9, url: url("milestone/9"), features: 1 }],
  features: [feature(61, "Filter spots by noise", ["Ana Lima", "Maya Okafor"], true), feature(62, "Save a favorite spot", ["Omar Haddad"], true), feature(63, "Opening hours and directions", [], false)],
  work: [
    { closed: ["Quiet hours filter", "Pick a noise level"], open: ["Search by campus"], closedInSprint: 5, reviewedInSprint: 1 },
    { closed: [], open: ["Subway directions"], closedInSprint: 4, reviewedInSprint: 3 },
    { closed: ["Sign-in errors"], open: [], closedInSprint: 1, reviewedInSprint: 4 },
    { closed: [], open: [], closedInSprint: 0, reviewedInSprint: 0 },
  ],
};

/** With the GitHub app on the team's repo. A team with sprints here has it under Sprint, and the others on their own page. */
export const Milestone: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, milestone })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const week = within(canvas.getByRole("region", { name: "Week 6 milestone" }));
    await expect(week.getByText("2 of 3 features done.")).toBeVisible();
    await expect(week.getByText("Due by class on Friday, March 12 at 3:00 PM.")).toBeVisible();
    await expect(within(week.getByRole("list", { name: "Milestones of Night Owls after Week 6" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 7, 2 features", "Week 9, 1 feature"]);
    await expect(within(week.getByRole("list", { name: "Week 6 features of Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Filter spots by noiseAna Lima and Maya OkaforDone", "Save a favorite spotOmar HaddadDone", "Opening hours and directionsNobody on the team is assignedOpen"]);
    await expect(week.getByRole("link", { name: "Open Week 6 on GitHub" })).toHaveAttribute("href", url("milestone/6"));
  },
};
/** The same milestone, by who does what of it. */
export const WhoDoesWhat: Story = {
  render: () => <PeoplePage {...own({ ...owls, milestone })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const work = within(canvas.getByRole("list", { name: "Who's on Night Owls" })).getAllByRole("listitem");
    await expect(work.map(({ textContent }) => textContent)).toContain("MOMaya Okafor (you)Week 6 homework doneNothing open for Week 6Closed 1 for Week 6: Sign-in errorsThis sprint: 1 issue closed, 4 pull requests reviewed");
  },
};

const lunch = { title: "Leftover lunch", by: "Ana Lima", about: "", pitch: { title: "Leftover lunch", problem: "My office throws food away after every meeting.", audience: "Anyone who works in a big building", canDo: ["Post what's left", "Claim a portion", "See what was saved"], solo: false, lookingFor: "Someone who likes maps" } };
/** A new team reads what it was put together for, before staff gave it a project. One that plans somewhere else has it on its one page. */
export const ANewTeam: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, project: "", projectUrl: null, badges: [], streak: 0, from: lunch })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Leftover lunch. C12, Spring")).toBeVisible();
    const card = within(canvas.getByRole("region", { name: "What you're building" }));
    await expect(card.getByText("Pitched by Ana Lima")).toBeVisible();
    await expect(card.getByText("My office throws food away after every meeting.")).toBeVisible();
  },
};

/** Once it has a project, the pitch is there to look back at, at the end. */
export const FromAChoice: Story = {
  render: () => <PeoplePage {...own({ ...owls, from: { title: "Night map", by: null, about: "Places to study after ten.", pitch: null } })} />,
  play: async ({ canvasElement }) => {
    const card = within(within(canvasElement).getByRole("region", { name: "What you're building" }));
    await expect(card.getByText("From your section's list")).toBeVisible();
    await expect(card.getByText("Places to study after ten.")).toBeVisible();
  },
};

/** A partner's team plans its own way, and has its people, homework and badges on its one page. */
export const PlansSomewhereElse: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, people: owls.people.map((one) => ({ ...one, roles: [] })) })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("navigation", { name: "Sprints" })).toBeNull();
    await expect(canvas.queryByRole("navigation", { name: "Pages of Night Owls" })).toBeNull();
    await expect(within(canvas.getByRole("list", { name: "Who's on Night Owls" })).getAllByRole("listitem")).toHaveLength(owls.people.length);
    await expect(canvas.getByRole("heading", { name: "Team badges" })).toBeVisible();
    await expect(canvas.getByText("This team plans its sprints somewhere else, so there's no plan here.")).toBeVisible();
    // It has none of the roles, so nothing says that they're open.
    await expect(canvas.queryByText(/TPM|Nobody is/)).toBeNull();
  },
};

export const MilestoneFinished: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, badges: earned([3, 4, 5, 6], [3, 4, 5]), milestone: { ...milestone, features: milestone.features.map((one) => ({ ...one, done: true })) } })} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^The team has the Week 6 milestone badge\./)).toBeVisible();
  },
};

export const NothingPlanned: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, repoUrl: url(""), milestone: { ...milestone, url: null, features: [] } })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/A week with nothing planned has no badge\./)).toBeVisible();
    await expect(canvas.queryByText(/gets the Week 6 milestone badge/)).toBeNull();
    await expect(canvas.getByRole("link", { name: "Open the repo on GitHub" })).toBeVisible();
    await expect(canvas.queryByText(/your team's label/)).toBeNull();
  },
};
/** In a repo with other teams, an issue is the team's by its label. */
export const NothingPlannedInASharedRepo: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, repoUrl: url(""), repoLabels: ["module: map"], milestone: { ...milestone, url: null, features: [] } })} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/A week with nothing planned has no badge\./)).toHaveTextContent("give the feature's issue the label type: feature, your team's label module: map and the milestone \"Week 6\"");
  },
};

/** The week before ended short, and the platform hasn't seen every issue of this one. */
export const LeftFromLastWeek: Story = {
  render: () => <PeoplePage {...own({ ...owls, plansHere: false, milestone: { ...milestone, unseen: true, behind: { week: 5, url: url("milestone/5"), features: ["Sign in with GitHub"] } } })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("One feature of Week 5 is still open")).toBeVisible();
    await expect(canvas.getByText(/^Sign in with GitHub\. Finish it, or your TPM can give it another week of this sprint/)).toBeVisible();
    await expect(canvas.getByText(/issues that the platform can't see yet/)).toBeVisible();
  },
};

export const YourTeam: Story = {
  render: () => <PeoplePage {...own(owls)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Night Owls" })).toBeVisible();
    await expect(canvas.getByText("3 of 4 done with Week 6 homework.")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Who's on Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["ALAna LimaWeek 6 homework done", "BCBen ColeHas the role TPMSecurityWeek 6 homework not yet", "MOMaya Okafor (you)Week 6 homework done", "OHOmar HaddadHas the role PlatformWeek 6 homework done"]);
    await expect(canvas.getByText(/gets the Week 6 homework badge when everyone is done\. Someone might need a hand/)).toBeVisible();
    await expect(canvas.getByText("3 weeks in a row")).toBeVisible();
    // One picture for every week, with the week in words.
    const milestones = within(canvas.getByRole("list", { name: "Milestones of Night Owls" }));
    await expect(milestones.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 3", "Week 4", "Week 5"]);
    await expect(new Set(milestones.getAllByRole("img", { name: "Milestone badge" }).map((img) => img.getAttribute("src")))).toEqual(new Set(["/badges/milestone.webp"]));
  },
};

export const EveryoneIsIn: Story = {
  render: () => <PeoplePage {...own({ ...owls, streak: 4, badges: earned([3, 4, 5], [3, 4, 5, 6]), people: owls.people.map((one) => ({ ...one, done: true })) })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("The team has the Week 6 homework badge.")).toBeVisible();
    await expect(canvas.queryByText(/need a hand/)).toBeNull();
  },
};

/** Someone on two teams, one of them new. */
export const TwoTeams: Story = {
  render: () => {
    const boats: TeamProgress = { ...owls, id: "boats", name: "Paper Boats", badges: [], streak: 0, people: [person("Maya Okafor", null, { you: true })] };
    return <PeoplePage {...own(boats, [owls, boats])} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Paper Boats" })).toBeVisible();
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getByRole("link", { name: "Night Owls" })).toHaveAttribute("href", "/me/team?team=owls");
    await expect(canvas.getByRole("link", { name: "Sprint" })).toHaveAttribute("href", "/me/sprint?team=boats");
    await expect(canvas.getByText(/^None yet/)).toBeVisible();
  },
};

/** Fellows who do interview prep instead. Nothing on it asks for a milestone or a role. */
export const WithoutAProject: Story = {
  render: () => <PeoplePage {...own({ ...owls, id: "un", name: "Unassigned", noProject: true, onGitHub: false, project: "", projectUrl: null, badges: [], streak: 0 })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Unassigned" })).toBeVisible();
    await expect(canvas.getByText("There's no sprint plan here, because this team isn't building a project.")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /which role/ })).toBeNull();
    await expect(canvas.queryByText(/milestone/)).toBeNull();
    await expect(canvas.getByText("None yet. The first one comes when everyone is done with a week's homework.")).toBeVisible();
  },
};

const team = (name: string, project: string, badges: EarnedBadge[], more = {}): BoardTeam => ({ id: name.toLowerCase().replace(" ", "-"), name, noProject: false, project, yours: false, badges, streak: 0, ...more });
const teams = [
  team("Corner Store", "Stock lists for small shops", earned([3, 5], [3, 4, 6])),
  team("Late Edition", "A campus paper that fits on a phone", earned([3, 4, 5], [5, 6]), { streak: 2 }),
  team("Night Owls", "A map of quiet places to study at night", earned([3, 4, 5, 6], [3, 4, 5, 6]), { streak: 4, yours: true }),
  team("Rooftop Signals", "Which campus Wi-Fi works where", earned([3, 4, 5, 6], [4, 5, 6]), { streak: 3 }),
  team("Side Door", "Which building entrances are step-free", []),
  team("Unassigned", "", earned([], [3, 5, 6]), { noProject: true }),
];
const place = { id: "c12.WEB_DEV", semesterId: "c12", track: "WEB_DEV" as const, name: "C12, Spring, Web dev" };
const weeks = [5, 6];
const moved = (name: string, level: string) => ({ name, image: null, profile: `/people/${name.split(" ")[0]!.toLowerCase()}`, level, picture: `/badges/${level.toLowerCase()}.webp` });
const board: TeamBoard = { place, set: TEAM_BADGES.WEB_DEV!, sprints: [1, 2, 3], sprint: 2, weeks, running: false, together: [{ kind: "MILESTONE", done: 5, of: 6 }, { kind: "HOMEWORK", done: 3, of: 6 }], apps: [{ name: "CTP Platform", done: 4, of: 5 }], movedUp: [moved("Ana Lima", "FE2"), moved("Gus Hale", "FE3")], teams: teams.map((one) => ({ ...one, badges: badgesIn(one.badges, weeks) })) };

export const EveryTeam: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place]} board={board} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const recap = within(canvas.getByRole("region", { name: "Sprint 2 recap" }));
    await expect(recap.getAllByRole("article").map((one) => one.getAttribute("aria-labelledby"))).toEqual(["team-corner-store", "team-late-edition", "team-night-owls", "team-rooftop-signals", "team-side-door", "team-unassigned"]);
    // Only this sprint's badges, and the homework streak.
    const night = within(recap.getByRole("article", { name: "Night Owls Your team" }));
    await expect(within(night.getByRole("list", { name: "Milestones of Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 5", "Week 6"]);
    await expect(night.getByText("4 weeks in a row")).toBeVisible();
    const movedUp = within(canvas.getByRole("list", { name: "Moved up" }));
    await expect(movedUp.getByRole("img", { name: "FE2 badge" })).toBeVisible();
    await expect(movedUp.queryByText(/Night Owls/)).toBeNull();
    await expect(canvas.getByRole("link", { name: "Show full screen" })).toHaveAttribute("href", "/me/teams/recap?board=c12.WEB_DEV&sprint=2");
    await expect(within(canvas.getByRole("navigation", { name: "Sprint" })).getByRole("link", { name: "Sprint 2" })).toHaveAttribute("aria-current", "page");
    // Nothing says that a team has none.
    await expect(canvas.getByRole("article", { name: "Side Door" }).textContent).toBe("Side Door Which building entrances are step-free");
    const without = within(canvas.getByRole("article", { name: "Unassigned" }));
    await expect(without.getByText("No project. It earns badges for homework.")).toBeVisible();
    await expect(without.queryByRole("heading", { name: "Milestones" })).toBeNull();
  },
};

/** Before the first sprint. Nobody moved up, and the page doesn't say so. */
export const BeforeTheFirstSprint: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place, { ...place, id: "c13.WEB_DEV", name: "C13, Spring, Web dev" }]} board={{ ...board, sprints: [], sprint: 0, weeks: [], together: [], apps: [], movedUp: [], teams: [] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No teams yet" })).toBeVisible();
    await expect(canvas.queryByText(/moved up/i)).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Show full screen" })).toBeNull();
    await expect(within(canvas.getByRole("navigation", { name: "Cohort and track" })).getAllByRole("link")).toHaveLength(2);
  },
};

export const Recap: Story = {
  render: () => <RecapView board={board} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Sprint 2 recap" })).toBeVisible();
    // The screen in class has no menu, and nobody's name on top.
    await expect(canvasElement.querySelector("[data-plain-screen]")).not.toBeNull();
    await expect(canvas.getByRole("link", { name: "Close" })).toHaveAttribute("href", "/me/teams?board=c12.WEB_DEV&sprint=2");
    await expect(within(canvas.getByRole("region", { name: "What we did together" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["5 of 6 teams finished everything they planned", "3 of 6 teams finished all their homework", "CTP Platform: 4 of 5 teams finished everything they planned."]);
    await expect(canvas.getByText("Homework, 4 weeks in a row")).toBeVisible();
    await expect(canvas.getAllByRole("img", { name: /^FE\d badge$/ }).map((img) => img.getAttribute("alt"))).toEqual(["FE2 badge", "FE3 badge"]);
    await expect(canvas.queryByText(/FE\d/)).toBeNull();
    await expect(canvas.getByText("CTP Platform: 4 of 5 teams finished everything they planned.")).toBeVisible();
    // A team without a badge in this sprint isn't named.
    await expect(canvas.queryByText("Side Door")).toBeNull();
  },
};

const meter = "https://github.com/example-day-larks/noise-meter";
const pull = (number: number, title: string, more = {}) => ({ number, title, url: `${meter}/pull/${number}`, draft: false, reviewed: false, ...more });
const larks: LinkedTeam = { id: "larks", name: "Day Larks", project: "Phones that measure how loud a room is", repoUrl: meter, is: "shown", pulls: [pull(11, "Show the level as a number, and what it's like in words"), pull(9, "Measure in the background", { reviewed: true }), pull(12, "Readings by room", { draft: true })], open: 3 };
const group = (name: string, about: string, teams: LinkedTeam[], others = teams): LinkedGroup => ({ name, about, others: others.map(({ id, name }) => ({ id, name })), teams });
const buddies = (...teams: LinkedTeam[]): TeamProgress => ({ ...owls, help: [group("Review buddies", "They look at each other's work.", teams)] });

/** Staff connected the team with another, to help each other. What could use a review there comes first, and nobody's name is with it. */
export const ConnectedTeam: Story = {
  render: () => <OthersPage {...own(buddies(larks))} timeline={null} span="near" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("group", { name: "Review buddies" })).toHaveTextContent("Review buddies with Day Larks. They look at each other's work.");
    // A timeline is only for teams of one app.
    await expect(canvas.queryByText(/timeline/i)).toBeNull();
    const pulls = within(canvas.getByRole("list", { name: "Open pull requests of Day Larks" }));
    await expect(pulls.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Show the level as a number, and what it's like in words, in a new tabNo review yet", "Measure in the background, in a new tabHas a review", "Readings by room, in a new tabDraftNo review yet"]);
    await expect(pulls.getByRole("link", { name: /^Measure in the background/ })).toHaveAttribute("href", `${meter}/pull/9`);
    await expect(canvas.getByRole("link", { name: /^See the code on GitHub of Day Larks/ })).toHaveAttribute("href", meter);
    await expect(canvas.queryByRole("link", { name: /^See all/ })).toBeNull();
  },
};

/** One team is in the same app, and is a buddy too. Its pull requests are only under the app, above the timeline they share. */
export const PartOfAnApp: Story = {
  render: () => <OthersPage {...own({ ...owls, app: group("Quiet Campus", "A map of quiet places.", [larks]), help: [group("Review buddies", "They look at each other's work.", [], [larks])] })} timeline={{ teamId: "owls", name: "Quiet Campus", about: "A map of quiet places.", timeline: { sprints: [], now: new Date("2027-03-08T15:00:00Z"), teams: [], waits: [] } }} span="near" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("region", { name: "Part of Quiet Campus" })).toHaveTextContent("With Day Larks. A map of quiet places.");
    await expect(canvas.getByRole("list", { name: "Open pull requests of Day Larks" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "The whole semester" })).toHaveAttribute("href", "/me/team/others?show=all");
    await expect(canvas.getByRole("group", { name: "Review buddies" })).toHaveTextContent("The pull requests of Day Larks are under Part of Quiet Campus.");
  },
};

/** What the card says when there's no list: a private repo, nothing open, no app on the repo, and no repo. */
export const ConnectedWithoutPullRequests: Story = {
  render: () => <OthersPage {...own(buddies({ ...larks, pulls: [], open: 0 }, { ...larks, id: "cats", name: "Alley Cats", project: "", is: "private", repoUrl: null, pulls: [], open: 0 }, { ...larks, id: "boats", name: "Paper Boats", is: "none", repoUrl: "https://github.com/example-paper-boats/harbor", pulls: [], open: 0 }, { ...larks, id: "doors", name: "Side Door", is: "none", repoUrl: null, pulls: [], open: 0 }))} timeline={null} span="near" />,
  play: async ({ canvas }) => {
    const card = within(canvas.getByRole("region", { name: "Teams you help" }));
    await expect(card.getByText("No open pull requests right now.")).toBeVisible();
    await expect(card.getByText("Their repo is private, so their pull requests aren't here.")).toBeVisible();
    await expect(card.getAllByRole("link", { name: /^See the code on GitHub/ }).map((link) => link.getAttribute("href"))).toEqual([meter, "https://github.com/example-paper-boats/harbor"]);
    await expect(card.queryByRole("list", { name: /^Open pull requests/ })).toBeNull();
  },
};

export const ConnectedWithManyPullRequests: Story = {
  render: () => <OthersPage {...own(buddies({ ...larks, pulls: Array.from({ length: 10 }, (_, index) => pull(index + 20, `Part ${index + 1} of the meter`)), open: 14 }))} timeline={null} span="near" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: /^See all 14 on GitHub/ })).toHaveAttribute("href", `${meter}/pulls`);
  },
};

const alone = { ...board, together: [], apps: [], movedUp: [moved("Fay Reed", "FE2")], teams: board.teams.slice(-1) };
/** A team without a project among the best. It says why it only has homework badges. */
export const EveryTeamWithoutAProject: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place]} board={alone} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No project. It earns badges for homework.")).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Milestones" })).toBeNull();
  },
};

/** The first weeks of a sprint. The page says so for everyone at once. */
export const SprintWithoutBadges: Story = {
  render: () => <BoardView frame={{ ...frame, current: "/me/teams" }} places={[place]} board={{ ...board, sprint: 3, weeks: [7, 8], running: true, together: [], apps: [], movedUp: [], teams: board.teams.map((one) => ({ ...one, badges: [] })) }} />,
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText(/^No badges/).map(({ textContent }) => textContent)).toEqual(["No badges yet."]);
    await expect(canvas.queryByRole("link", { name: "Show full screen" })).toBeNull();
  },
};

export const RecapWithoutAProject: Story = {
  render: () => <RecapView board={alone} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No project, so homework badges only")).toBeVisible();
  },
};
