import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import type { AdvancementFrameProps } from "../../app/me/advancement/advancement-frame";
import { BadgesView } from "../../app/me/advancement/badges/badges-view";
import { EvidenceView } from "../../app/me/advancement/evidence/evidence-view";
import { LevelView } from "../../app/me/advancement/level-view";
import { StandupsView } from "../../app/me/advancement/standups/standups-view";
import { WeeksView } from "../../app/me/advancement/weeks/weeks-view";
import { Toaster } from "../../components/ui/sonner";
import type { BadgeToSee } from "../../lib/badges/badges";
import { NO_FEEDBACK } from "../../lib/badges/evidence";
import type { AdvancementTop, OwnEvidence, OwnKudos, OwnLevel, OwnNotes, OwnWeeks } from "../../lib/badges/own";
import type { Cell, CellState } from "../../lib/badges/weeks";
import { advancementPages, type AdvancementPath } from "../../lib/dashboard/advancement-pages";
import type { Claims } from "../../lib/homework/entry";

const save = createFetchStub(() => jsonResponse({ ok: true }));
const now = new Date("2027-02-13T00:00:00Z");

const meta = {
  title: "Pages/Advancement",
  parameters: { pathname: "/me/advancement" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: save.install,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const badges: BadgeToSee[] = [
  { kind: "LEVEL", label: "FE2", picture: "/badges/fe2.webp", shown: true },
  { kind: "DEVOPS", label: "DevOps", picture: "/badges/devops.webp", shown: false },
];
const viewer = { userId: "maya", places: [{ role: "FELLOW" as const, sectionId: "friday", sectionName: "Friday 3:00 PM", sectionSlug: "friday", cohortId: "spring", semesterId: "spring", track: "WEB_DEV" as const }] };
const on = (current: AdvancementPath): AdvancementFrameProps => ({ pages: advancementPages(viewer, badges), current, level: badges[0]! });
const top: AdvancementTop = { section: "Friday 3:00 PM", week: 3, entry: "/homework/week/3/self-advocacy" };
const cell = (state: CellState, of = 3, done = of): Cell => ({ state, of, done, late: state === "late" ? 1 : 0, missing: state === "missing" ? of - done : 0 });
const claims: Claims = {
  agents: { text: "I asked before I built anything, and it changed my plan.", link: "", picked: [{ from: "interview", turns: [{ who: "You", text: "Do two people with the same name count as one?" }, { who: "Interviewer", text: "Good question. They don't." }] }] },
  execution: { text: "I found a bug before it went out.", link: "https://example.com/pull/7" },
  ownership: { text: "I turned “add search” into four issues before anyone wrote code.", link: "https://example.com/issues/12" },
  collaboration: { text: "I paired twice this week. Next I want to lead a review.", link: "" },
  kudos: { noOne: true, people: [] },
};

const level: OwnLevel = {
  top,
  level: 2,
  ladder: true,
  accepted: { agents: 0, execution: 1, ownership: 0, collaboration: 0 },
  notes: [{ semesterId: "spring", sprint: 2, weeks: [5, 6], text: "You moved up to FE2.\n\nStill needed for FE3: Ownership.", northStar: "Start a review that your whole team uses.", sentAt: "2027-03-06T15:00:00.000Z" }, { semesterId: "spring", sprint: 1, weeks: [3, 4], text: "Keep going.", northStar: null, sentAt: "2027-02-20T15:00:00.000Z" }],
};
const evidence: OwnEvidence = {
  top,
  semesters: [
    {
      semesterId: "spring",
      name: "C12, Spring",
      track: "Web development",
      entries: [{ submissionId: "e2", week: 2, claims, feedback: { ...NO_FEEDBACK, execution: { words: "", feedback: { accepted: true, level: null, note: "You found it before it went out, and the link shows how.", at: "2027-02-13T15:00:00.000Z", changed: false } }, collaboration: { words: "", feedback: { accepted: false, level: null, note: "Link a review you gave.", at: "2027-02-13T15:00:00.000Z", changed: false } } } }, { submissionId: "e1", week: 1, claims: { ...claims, collaboration: { text: "My review found a button that did nothing on a phone.", link: "" } }, feedback: NO_FEEDBACK }],
    },
  ],
};
const weeks: OwnWeeks = {
  top,
  weeks: [
    { week: 1, due: new Date("2027-02-05T20:00:00Z"), current: false, homework: cell("on-time"), entry: cell("on-time", 1) },
    { week: 2, due: new Date("2027-02-12T20:00:00Z"), current: false, homework: cell("late"), entry: cell("on-time", 1) },
    { week: 3, due: new Date("2027-02-19T20:00:00Z"), current: true, homework: cell("open", 3, 2), entry: cell("open", 1, 0) },
  ],
  classes: [
    { id: "class-1", week: 1, startsAt: new Date("2027-01-29T20:00:00Z"), inPerson: false, outcome: "here", excusedAhead: false, reason: "", ask: null, confirmed: true, cameraShare: 86 },
    { id: "class-2", week: 2, startsAt: new Date("2027-02-05T20:00:00Z"), inPerson: true, outcome: "unexcused", excusedAhead: false, reason: "", ask: null, confirmed: true, cameraShare: null },
    { id: "class-3", week: 3, startsAt: new Date("2027-02-12T20:00:00Z"), inPerson: false, outcome: null, excusedAhead: false, reason: "", ask: null, confirmed: false, cameraShare: null },
  ],
};
const kudos: OwnKudos = {
  top,
  picksRoles: true,
  roles: [
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 3, weeks: [7, 8], role: "DEVOPS", is: "on now", going: "You can still earn it. One good week is enough.", why: null, checks: [{ goal: "Main is green when your Week 7 class starts", now: "It was red.", is: "missed" }, { goal: "Main is green when your Week 8 class starts", now: "Main is green now. Class starts on Friday, March 26 at 3:00 PM.", is: "so far" }], given: false, has: false },
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 2, weeks: [5, 6], role: "TPM", is: "met", why: null, going: null, checks: [{ goal: "Your team finishes its Week 5 milestone", now: "3 of 3 features done.", is: "done" }], given: false, has: false },
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 1, weeks: [3, 4], role: "PLATFORM", is: "not counted", going: null, why: "This one is for teams that share a repo. Yours has one of its own, so no other team uses the code in it.", checks: [], given: false, has: false },
  ],
  kudos: [{ submissionId: "k1", from: "Omar Reyes", week: 2, text: "Maya Okafor helped me with reading a failing test, and now I start from the first red line.", seen: true }],
  gave: [{ sprint: 1, weeks: [3, 4], is: "given" }, { sprint: 2, weeks: [5, 6], is: "open" }],
};
const standups: OwnNotes = {
  top,
  sprints: [{ semesterId: "spring", sprint: 2, weeks: [5, 6], notes: [{ week: 6, team: "Night Owls", open: true, note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: { did: "Drew the tables, and wrote down why.", next: "Search.", inTheWay: "", at: "2027-03-05T21:10:00.000Z", by: null } }, { week: 5, team: "Night Owls", open: true, note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: null }] }, { semesterId: "spring", sprint: 0, weeks: [], notes: [{ week: 2, team: "Night Owls", open: true, note: null, own: { did: "Drew the tables, and wrote down why.", next: "Search.", inTheWay: "", at: "2027-03-05T21:10:00.000Z", by: null } }] }],
};

/** Where they stand and what the next level asks for, with how many of their claims were accepted. */
export const YourLevel: Story = {
  render: () => <LevelView frame={on("/me/advancement")} own={level} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "You're at FE2, Contributing." })).toBeVisible();
    await expect(canvas.getByText("FE3 is Independent: you own features start to finish.")).toBeVisible();
    const levels = within(canvas.getByRole("navigation", { name: "Levels" }));
    await expect(levels.getAllByRole("listitem").map((stop) => stop.textContent)).toEqual(["FE1 (done)", "FE2", "FE3 (coming up)", "FE4 (coming up)"]);
    await expect(canvas.getByRole("link", { name: "Write this week's entry" })).toHaveAttribute("href", "/homework/week/3/self-advocacy");
    const pages = within(canvas.getByRole("navigation", { name: "Your advancement" }));
    await expect(pages.getAllByRole("link").map(({ textContent }) => textContent)).toEqual(["Your level", "Evidence", "Week by week", "Badges and kudos", "Standup notes"]);
    await expect(pages.getByRole("link", { current: "page" })).toHaveTextContent("Your level");
    const asks = within(canvas.getByRole("region", { name: "What FE3 asks for" }));
    await expect(asks.getByText("1 accepted")).toBeVisible();
    await expect(asks.getAllByText("None accepted yet")).toHaveLength(3);
    await expect(asks.getByText(/^It counts the claims that were accepted as evidence this semester, for any level\./)).toBeVisible();
    await expect(canvas.getByRole("article", { name: "After Sprint 2" })).toHaveTextContent("Still needed for FE3: Ownership.");
    await expect(canvas.getByText("Read the one before")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Your North Star" })).getByText("Start a review that your whole team uses.")).toBeVisible();
    // This page isn't only theirs, and says so.
    await expect(canvas.getByText(/^Your instructors and CTP staff can see this page, and your TAs see parts of it/)).toBeVisible();
  },
};

export const YourLevelOnAPhone: Story = { render: YourLevel.render, tags: ["!design-system"], globals: { viewport: { value: "mobile1" } } };

/** The first day: a level, and nothing counted yet. */
export const NothingYet: Story = {
  render: () => <LevelView frame={{ ...on("/me/advancement"), level: { kind: "LEVEL", label: "FE1", picture: "/badges/fe1.webp", shown: false } }} own={{ ...level, top: { section: "Friday 3:00 PM", week: null, entry: null }, level: 1, accepted: { agents: 0, execution: 0, ownership: 0, collaboration: 0 }, notes: [] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Write this week's entry" })).toBeNull();
    await expect(canvas.getAllByText("None accepted yet")).toHaveLength(4);
    await expect(canvas.queryByRole("region", { name: "Your North Star" })).toBeNull();
  },
};

/** Nothing comes after the last level. */
export const LastLevel: Story = {
  tags: ["!design-system"],
  render: () => <LevelView frame={on("/me/advancement")} own={{ ...level, level: 4 }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "You're at FE4, Force Multiplier." })).toBeVisible();
    await expect(canvas.queryByText("Next")).toBeNull();
    await expect(canvas.getByRole("region", { name: "What FE4 asks for" })).toBeVisible();
  },
};

/** Data science doesn't use the ladder, so the page doesn't say what a level asks for. */
export const WithoutTheLadder: Story = {
  tags: ["!design-system"],
  render: () => <LevelView frame={on("/me/advancement")} own={{ ...level, ladder: false, notes: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("region", { name: /asks for/ })).toBeNull();
  },
};

/** A link to a part of the page as it was before goes on to that part's page. */
export const OldLink: Story = {
  tags: ["!design-system"],
  render: () => <LevelView frame={on("/me/advancement")} own={level} />,
  play: async () => {
    try {
      window.location.hash = "kudos";
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/me/advancement/badges#kudos"));
    } finally {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  },
};

/** The newest claim for each part, with what was said about it beside it, and every week under them. */
export const Evidence: Story = {
  render: () => <EvidenceView frame={on("/me/advancement/evidence")} own={evidence} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your advancement" })).toBeVisible();
    await expect(canvas.getAllByText("Accepted as evidence")[0]).toBeVisible();
    await expect(canvas.getByText("2 claims, 1 accepted")).toBeVisible();
    await expect(canvas.getByText(/It can be for the level you're at or a lower one, so ask your TA or instructor which one\.$/)).toBeVisible();
    await expect(canvas.getAllByText("Link a review you gave.")[0]).toBeVisible();
    await userEvent.click(canvas.getByText("Read all 2 weeks"));
    await expect(canvas.getByText("My review found a button that did nothing on a phone.")).toBeVisible();
  },
};

export const NoEvidenceYet: Story = {
  tags: ["!design-system"],
  render: () => <EvidenceView frame={on("/me/advancement/evidence")} own={{ top, semesters: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^Nothing is turned in yet\./)).toBeVisible();
  },
};

/** Every class is in the table, and only what they can ask about is under it. */
export const WeekByWeek: Story = {
  render: () => <WeeksView userId="maya" now={now} frame={on("/me/advancement/weeks")} own={weeks} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/the homework count paused there/)).toBeVisible();
    await expect(canvas.getByText("Unexcused absence")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Table of weeks" })).getByText("Not marked")).toBeVisible();
    await expect(canvas.getByText("Camera 86%")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Classes you missed, and excuses" })).getAllByRole("listitem")).toHaveLength(1);
    await expect(canvas.getAllByRole("button", { name: /^Ask to be excused/ })).toHaveLength(1);
    await expect(canvas.getByText("Pull requests, reviews and issues don't count here. Link the ones that matter in your entry.")).toBeVisible();
  },
};

export const WeekByWeekOnAPhone: Story = { render: WeekByWeek.render, tags: ["!design-system"], globals: { viewport: { value: "mobile1" } } };

export const NoWeeksYet: Story = {
  tags: ["!design-system"],
  render: () => <WeeksView userId="maya" now={now} frame={on("/me/advancement/weeks")} own={{ top, weeks: [], classes: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No homework is out yet this semester.")).toBeVisible();
  },
};

/** The badges for their roles, what other fellows wrote about them, and which badges others see. */
export const BadgesAndKudos: Story = {
  render: () => <BadgesView frame={on("/me/advancement/badges")} badges={badges} onTeam own={kudos} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("list", { name: "Role badges" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "your team's page" })).toHaveAttribute("href", "/me/team");
    await expect(within(canvas.getByRole("region", { name: "Your roles, by sprint" })).getByText("Requirements met")).toBeVisible();
    await expect(canvas.getByText(/reading a failing test/)).toBeVisible();
    await expect(canvas.getByText("Weeks 3 and 4. Given")).toBeVisible();
    await userEvent.click(canvas.getByRole("switch", { name: "Show DevOps on my profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalled());
  },
};

/** Someone who was never a fellow can have a role badge. They aren't on the ladder, so this is their only page and there's no row of pages. */
export const BadgesWithoutALevel: Story = {
  tags: ["!design-system"],
  render: () => <BadgesView frame={{ pages: advancementPages({ userId: "sam", places: [] }, badges.slice(1)), current: "/me/advancement/badges", level: null }} badges={badges.slice(1)} onTeam={false} own={{ top: { section: null, week: null, entry: null }, picksRoles: false, roles: [], kudos: [], gave: [] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("navigation", { name: "Your advancement" })).toBeNull();
    await expect(canvas.queryByRole("region", { name: "Kudos for helping" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "your team's page" })).toBeNull();
    await expect(canvas.getByRole("switch", { name: "Show DevOps on my profile" })).toBeVisible();
  },
};

/** One sprint at a time, the newest first. */
export const StandupNotes: Story = {
  render: () => <StandupsView frame={on("/me/advancement/standups")} picked={{}} own={standups} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picks = within(canvas.getByRole("navigation", { name: "Sprint" }));
    await expect(picks.getByRole("link", { current: "page" })).toHaveTextContent("Sprint 2");
    await expect(picks.getByRole("link", { name: "Before Sprint 1" })).toHaveAttribute("href", "/me/advancement/standups?sprint=0");
    const sprint = within(canvas.getByRole("region", { name: "Sprint 2" }));
    await expect(sprint.getByText("You wrote this on March 5")).toBeVisible();
    await expect(sprint.getAllByText("Ana Lima wrote this on March 5")).toHaveLength(2);
    // Each week opens its own notes.
    await expect(sprint.getByRole("link", { name: "Change your version for Week 6" })).toHaveAttribute("href", "/me/team?week=6");
    await expect(sprint.getByRole("link", { name: "Write your own version for Week 5" })).toHaveAttribute("href", "/me/team?week=5");
  },
};

/** With notes from two semesters, a pick says which one it's from. Each has a Sprint 1. */
export const StandupNotesOfTwoSemesters: Story = {
  tags: ["!design-system"],
  render: () => <StandupsView frame={on("/me/advancement/standups")} picked={{ sprint: "2", semester: "fall" }} own={{ top, sprints: [{ ...standups.sprints[0]!, name: "C12, Spring" }, { ...standups.sprints[0]!, semesterId: "fall", name: "C12, Fall" }] }} />,
  play: async ({ canvasElement }) => {
    const picks = within(within(canvasElement).getByRole("navigation", { name: "Sprint" }));
    await expect(picks.getByRole("link", { current: "page" })).toHaveTextContent("C12, Fall, Sprint 2");
    await expect(picks.getByRole("link", { name: "C12, Spring, Sprint 2" })).toHaveAttribute("href", "/me/advancement/standups?sprint=2&semester=spring");
  },
};

export const NoStandupNotesYet: Story = {
  tags: ["!design-system"],
  render: () => <StandupsView frame={on("/me/advancement/standups")} picked={{}} own={{ top, sprints: [] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^Nothing is here yet\./)).toBeVisible();
  },
};
