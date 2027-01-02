import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { page as browser } from "vitest/browser";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { AdvancementView } from "../../app/me/advancement/advancement-view";
import { DashboardFrame } from "../../app/me/dashboard-frame";
import { Overview, type OverviewProps } from "../../app/me/overview";
import { MovedParts } from "../../components/ctp/moved-parts";
import { PartnerNotice } from "../../components/ctp/partner-notice";
import { HelpUseSection } from "../../components/homework/help-use";
import { HomeworkFeed } from "../../components/homework/homework-feed";
import { Toaster } from "../../components/ui/sonner";
import { NO_FEEDBACK } from "../../lib/badges/evidence";
import type { OwnAdvancement } from "../../lib/badges/own";
import type { Cell, CellState } from "../../lib/badges/weeks";
import type { OwnClass } from "../../lib/class-docs/own-classes";
import type { Claims } from "../../lib/homework/entry";
import type { HomeworkWeek, WeekItem } from "../../lib/homework/fellow";
import { oldParts, type DashboardPages, type DashboardPath } from "../../lib/dashboard/pages";
import { ownPages } from "../../lib/dashboard/own-pages";
import { quotaOf } from "../../lib/homework/quota";

const save = createFetchStub(() => jsonResponse({ ok: true }));
const now = new Date("2027-02-10T20:00:00Z");
const place = (role: "FELLOW" | "INSTRUCTOR") => ({ role, sectionId: "friday", sectionName: "Friday", sectionSlug: "friday", cohortId: "spring", semesterId: "spring", track: "WEB_DEV" as const });
const viewer = (role?: "FELLOW" | "INSTRUCTOR") => ({ userId: "me", places: role ? [place(role)] : [] });

const ALL: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/advancement", title: "Advancement" }, { url: "/me/ai", title: "Your AI" }];
const DROPPED: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/homework", title: "Homework" }];
const only = (...urls: DashboardPath[]) => ALL.filter(({ url }) => urls.includes(url));
/** One page of the dashboard, in the frame they all have. */
const On = ({ page, pages = ALL, children }: { page: DashboardPath; pages?: DashboardPages; children: ReactNode }) => (
  <DashboardFrame pages={pages} current={page}>
    {children}
  </DashboardFrame>
);
const item = (slug: string, title: string, progress: WeekItem["progress"]): WeekItem => ({ slug, title, kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false, optional: false });
const weeks: HomeworkWeek[] = [
  { week: 1, due: new Date("2027-02-05T20:00:00Z"), current: false, waiting: [], items: [item("longest-name", "The longest name on the list", "past-due"), item("line-up", "Line up", "past-due"), item("watch-the-talk", "Watch the talk", "excused")] },
  { week: 2, due: new Date("2027-02-12T20:00:00Z"), current: true, waiting: [], items: [item("coat-check", "Coat check", "started"), item("self-advocacy", "Self-advocacy, week 2", "not-started"), item("thirsty-plants", "Which plants are thirsty?", "turned-in"), { ...item("notes", "Notes that go missing", "not-started"), interviewPrep: true, optional: true }] },
];
const maya: OverviewProps = { weeks, own: ownPages(["FELLOW"], viewer("FELLOW")) };
const turnedIn = { itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE" as const, state: "turned-in" as const, at: new Date("2027-02-03T17:00:00Z"), shared: null };

const meta = {
  title: "Pages/Dashboard",
  parameters: { pathname: "/me" },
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

/** Their teams, with who else is on them. */
export const OnATeam: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} hasTeamPage teams={[{ id: "before", name: "Paper Boats", cohort: "C12, Fall", section: null, past: true, project: "A bus tracker", projectUrl: null, repoUrl: null, others: [], partners: [], keys: [] }, { id: "owls", name: "Night Owls", cohort: "C12", section: "Friday 3:00 PM", plans: true, project: "A map of late-night study spots", projectUrl: "https://owls.example.com", repoUrl: null, others: [{ name: "Ana Lima", profile: "/people/ana", image: null }, { name: "Ben Cole", profile: null, image: null }], partners: ["Tomas Reyes"], keys: [{ environment: "PRODUCTION", name: null, shares: false, owner: "PARTNER", stopped: null, lastDay: "May 14, 2027", parts: [{ name: "generate", used: 1.4, limit: 3, unit: "usd", period: "month" }, { name: "summarize", used: 2.8, limit: 3, unit: "usd", period: "month" }, { name: "image", used: 0, limit: 3, unit: "usd", period: "month" }] }, { environment: "STAGING", name: null, shares: false, owner: null, stopped: "is paused", lastDay: "No last day", parts: [{ name: "generate", used: 0, limit: 3, unit: "usd", period: "month" }] }] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const team = within(canvas.getByRole("region", { name: "Your team" }));
    await expect(team.getByRole("heading", { name: "Night Owls" })).toBeVisible();
    await expect(team.getByRole("link", { name: "Night Owls" })).toHaveAttribute("href", "/me/team");
    await expect(team.getByRole("link", { name: "This sprint of Night Owls" })).toHaveAttribute("href", "/me/sprint");
    await expect(team.getByRole("link", { name: "Standup notes of Night Owls" })).toHaveAttribute("href", "/me/sprint/standup");
    await expect(team.getByText("With Ana Lima and Ben Cole")).toBeVisible();
    // Only what's close to a limit or stopped is there right away.
    await expect(team.getByText("Summaries, production key: $2.80 of $3.00 used")).toBeVisible();
    await expect(team.getByText("The staging key is paused.")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "From the fall" })).getByRole("heading", { name: "Paper Boats" })).toBeVisible();
    await userEvent.click(team.getByText(/^Project, people and keys/));
    const others = within(team.getByRole("list", { name: "Also on Night Owls" }));
    await expect(others.getAllByRole("listitem")).toHaveLength(2);
    await expect(others.getByRole("link", { name: "Ana Lima" })).toHaveAttribute("href", "/people/ana");
    // Ben's profile is private.
    await expect(others.getByText("Ben Cole").closest("a")).toBeNull();
    await expect(team.getByText("EPL partner: Tomas Reyes. They see the team's name, its project with its links, and the names of who's on it now, with the pictures and profiles that members can open.")).toBeVisible();
    await expect(team.getByRole("link", { name: "Public page of Night Owls" })).toHaveAttribute("href", "/projects/owls");
    await expect(team.getByRole("link", { name: "Open the project of Night Owls, in a new tab" })).toHaveAttribute("href", "https://owls.example.com");
    // What the project used, for each of its sites, and never a key or whose it was.
    const production = team.getByRole("list", { name: "Limits of the production key of Night Owls" });
    await expect(production).toHaveTextContent("$1.40 of $3.00 a month, $1.60 left");
    await expect(production).toHaveTextContent("$2.80 of $3.00 a month, $0.20 left");
    await expect(production).toHaveTextContent("Close to the limit");
    await expect(team.getByText("Staging", { exact: true }).parentElement).toHaveTextContent("Staging is paused");
    // Only the production key uses a partner's backend.
    await expect(team.getAllByText(/An EPL partner owns the model backend this key uses\..*they may be able to read your prompts and the answers/)).toHaveLength(1);
  },
};

const newTeam = { cohort: "C12, Spring", section: "Friday 3:00 PM", project: "", projectUrl: null, repoUrl: null, others: [{ name: "Ana Lima", profile: null, image: null }], partners: [], keys: [] };
/** What a new team builds and does next, before anyone typed a project. */
export const OnANewTeam: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} hasTeamPage teams={[{ ...newTeam, id: "lunch", name: "Leftover lunch", plans: true, next: "roles", from: { title: "Leftover lunch", by: "Ana Lima", about: "", pitch: null } }, { ...newTeam, id: "map", name: "Garden map", next: "meet", from: { title: "Garden map", by: null, about: "A map of every community garden.", pitch: null } }, { ...newTeam, id: "un", name: "Unassigned", next: "prep" }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const teams = within(within(canvasElement).getByRole("region", { name: "Your teams" })).getAllByRole("listitem").filter((item) => within(item).queryByRole("heading", { level: 3 }));
    await expect(teams[0]).toHaveTextContent("You're building Leftover lunch, pitched by Ana Lima.Next: pick your roles in class, and plan your first sprint together.");
    await expect(teams[1]).toHaveTextContent("You're building Garden map.Next: meet your team in class");
    await expect(teams[2]).toHaveTextContent("Next: the Interview Prep Tasks in your homework.");
    await expect(teams[2]).not.toHaveTextContent("You're building");
  },
};

export const Fellow: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} backendNotices={{ partner: { since: "2027-03-02", named: true }, staff: false, other: false }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your dashboard" })).toBeVisible();
    await expect(canvas.getByText(/^Only you can open this page\./)).toBeVisible();
    // Their account is on the page about themselves.
    await expect(canvas.queryByRole("link", { name: /profile/ })).toBeNull();
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["This week"]);
    const due = within(canvas.getByRole("region", { name: "This week" }));
    // Something optional isn't in what they have to do.
    await expect(due.queryByText("Notes that go missing")).toBeNull();
    await expect(due.getAllByRole("listitem")).toHaveLength(2);
    await expect(due.getByRole("link", { name: "Coat check" })).toHaveAttribute("href", "/homework/week/2/coat-check");
    await expect(due.getByRole("link", { name: "2 still open from Week 1" })).toHaveAttribute("href", "/homework");
    // The way to the other pages is the menu of the platform, so the page has none of its own.
    await expect(canvas.queryByRole("navigation")).toBeNull();
    // What a partner sees of them is on the first page, and not only with their AI help.
    await expect(canvas.getByText(/^An EPL partner owns the model backend your key uses\. They can see your name. They see how much everyone on it uses together, and may be able to read what you send and the answers\./)).toBeVisible();
  },
};

const classNow = { id: "c3", week: 3, section: "Friday 3:00 PM", startsAt: new Date("2027-02-10T20:30:00Z"), over: false, confirmed: false, links: [{ href: "/teaching/attendance/c3", text: "Mark attendance" }, { href: "/syllabus/show?section=friday&week=3", text: "Show the syllabus" }, { href: "/admin/homework/quiz", text: "Open the quiz" }] };
const webDev: OwnClass = { track: "WEB_DEV", syllabus: { href: "/syllabus", title: "Week 2: Queues at a lemonade stand", thisWeek: true, next: "The next class is Week 3, Friday, February 12, 3:00 PM." }, docs: [{ href: "/class-docs/homework-guide", title: "Homework guide" }, { href: "/class-docs/ladder", title: "Fellow ladder" }, { href: "/class-docs/interview-prep", title: "Interview prep" }] };
/** What class is about this week is under what's due, with the ways to the syllabus and the class docs. */
export const WithTheSyllabus: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} ownClasses={[webDev]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["This week", "Class"]);
    const about = within(canvas.getByRole("region", { name: "Class" }));
    await expect(about.getByText("Syllabus, this week")).toBeVisible();
    await expect(about.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Week 2: Queues at a lemonade stand", "/syllabus"], ["Homework guide", "/class-docs/homework-guide"], ["Fellow ladder", "/class-docs/ladder"], ["Interview prep", "/class-docs/interview-prep"]]);
  },
};
/** A fellow in both tracks has both. A syllabus that's a document somewhere else opens there, and has no class docs here. */
export const InTwoTracks: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} ownClasses={[webDev, { track: "DATA_SCIENCE", syllabus: { href: "https://example.com/syllabus", title: "Open the syllabus", thisWeek: false, next: null }, docs: [] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const other = within(within(canvasElement).getByRole("region", { name: "Data science class" }));
    await expect(other.getByRole("link", { name: "Open the syllabus" })).toHaveAttribute("target", "_blank");
    await expect(other.queryByText("Class docs")).toBeNull();
  },
};
/** A claim that got "not yet" waits on the dashboard until they send it again. */
export const ClaimGotNotYet: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} own={{ notes: [], waiting: [{ href: "/homework/week/1/self-advocacy-1", text: "Your Collaboration claim from Week 1 got “Not yet”", about: "Read the note, change the claim and send it again. It has no due date." }] }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "Your Collaboration claim from Week 1 got “Not yet”" });
    await expect(link).toHaveAttribute("href", "/homework/week/1/self-advocacy-1");
    await expect(link.closest("li")).toHaveTextContent("It has no due date.");
  },
};
/** On the day of class, what an instructor does then is on top. A TA doesn't have the quiz. */
export const ClassDay: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview {...maya} weeks={null} own={ownPages(["INSTRUCTOR"], viewer("INSTRUCTOR"))} classes={[classNow]} now={now} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const card = within(within(canvasElement).getByRole("region", { name: "Week 3, Friday 3:00 PM" }));
    await expect(card.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Mark attendance", "/teaching/attendance/c3"], ["Show the syllabus", "/syllabus/show?section=friday&week=3"], ["Open the quiz", "/admin/homework/quiz"]]);
    await expect(card.getByText(/^Class starts/)).toBeVisible();
  },
};
/** After class, until the next day. */
export const AfterClass: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview {...maya} weeks={null} own={ownPages(["INSTRUCTOR"], viewer("INSTRUCTOR"))} classes={[{ ...classNow, startsAt: new Date("2027-02-10T15:00:00Z"), over: true, links: [{ href: "/teaching/attendance/c3", text: "Confirm attendance" }, { href: "/me/teams/work?section=friday&week=3&notes=open", text: "Write team notes" }] }]} now={now} />
    </On>
  ),
};

/** A phone has the menu behind a button, so the pages are on the dashboard too. */
export const OnAPhone: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} pages={[{ href: "/homework", text: "Homework" }, { href: "/me/advancement", text: "Advancement" }, { href: "/directory", text: "Directory" }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const { innerWidth, innerHeight } = window;
    const pages = () => within(canvasElement).queryByRole("region", { name: "Your pages" });
    try {
      await browser.viewport(1280, 800);
      await waitFor(() => expect(pages()).toBeNull());
      await browser.viewport(390, 800);
      await waitFor(() => expect(pages()).not.toBeNull());
      await expect(within(pages()!).getByRole("link", { name: "Homework" })).toHaveAttribute("href", "/homework");
    } finally {
      await browser.viewport(innerWidth, innerHeight);
    }
  },
};

/** A quiz ends when the instructor closes it, so it's first. Part 2 is still locked, so not everything is in. */
export const QuizAndPartTwo: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} weeks={[{ ...weeks[1]!, waiting: [{ week: 1, slug: "umbrellas-1", title: "Lost umbrellas, Part 1", optional: false }], items: [item("coat-check", "Coat check", "started"), { ...item("warm-up", "Warm-up", "not-started"), kind: "QUESTIONS", quiz: true }] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const due = within(within(canvasElement).getByRole("region", { name: "This week" }));
    await expect(due.getAllByRole("link").map((link) => link.textContent)).toEqual(["Warm-up", "Coat check", "Lost umbrellas, Part 1"]);
    await expect(due.getByText("Quiz. Open until your instructor closes it.")).toBeVisible();
    await expect(due.getByText("Part 2 opens once you turn in Part 1.")).toBeVisible();
  },
};

/** An instructor opened a quiz of an earlier week, and votes for the project of that week are still open. */
export const QuizOfAnotherWeek: Story = {
  tags: ["!design-system"],
  render: () => (
    <On page="/me">
      <Overview {...maya} weeks={[{ ...weeks[1]!, waiting: [], items: [item("coat-check", "Coat check", "turned-in"), { ...item("other-quiz", "A quiz of their old section", "started"), kind: "QUESTIONS", quiz: true, notOut: true }] }, { ...weeks[0]!, items: [{ ...item("projects", "Project pitches", "not-started"), kind: "PITCH", closes: { pitches: new Date("2027-02-05T20:00:00Z"), votes: new Date("2027-02-09T22:00:00Z") } }, { ...item("first-quiz", "First quiz", "not-started"), kind: "QUESTIONS", quiz: true }, { ...item("old-quiz", "Quiz of the old section", "started"), kind: "QUESTIONS", quiz: true, notOut: true }] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const due = within(within(canvasElement).getByRole("region", { name: "This week" }));
    await expect(due.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([`/homework/week/${weeks[0]!.week}/first-quiz`, `/homework/week/${weeks[0]!.week}/projects`]);
    await expect(due.getByText(new RegExp(`^From Week ${weeks[0]!.week}\\. `))).toBeVisible();
    await expect(due.getByText(`Quiz from Week ${weeks[0]!.week}. Open until your instructor closes it.`)).toBeVisible();
    await expect(due.getByText(/^Everything that's open/)).toBeVisible();
  },
};

/** A quiz has no due date, so with nothing else left the week doesn't say one. A quiz that isn't open for them isn't something to do. */
export const OnlyAQuizIsLeft: Story = {
  tags: ["!design-system"],
  render: () => (
    <On page="/me">
      <Overview {...maya} weeks={[{ ...weeks[1]!, waiting: [], items: [item("coat-check", "Coat check", "turned-in"), { ...item("warm-up", "Warm-up", "not-started"), kind: "QUESTIONS", quiz: true }, { ...item("other-quiz", "A quiz of their old section", "started"), kind: "QUESTIONS", quiz: true, notOut: true }] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const due = within(within(canvasElement).getByRole("region", { name: "This week" }));
    await expect(due.getByText(`Only the quiz is left for Week ${weeks[1]!.week}.`)).toBeVisible();
    await expect(due.queryByText(/^Due /)).toBeNull();
    await expect(due.getAllByRole("link").map((link) => link.textContent)).toEqual(["Warm-up"]);
  },
};

/** Only Part 2 is left, and it's locked. That isn't everything. */
export const OnlyPartTwoIsLeft: Story = {
  tags: ["!design-system"],
  render: () => (
    <On page="/me">
      <Overview {...maya} weeks={[{ ...weeks[1]!, waiting: [{ week: 1, slug: "umbrellas-1", title: "Lost umbrellas, Part 1", optional: false }], items: [item("coat-check", "Coat check", "turned-in")] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const due = within(within(canvasElement).getByRole("region", { name: "This week" }));
    await expect(due.queryByText(/^Everything that's open/)).toBeNull();
    await expect(due.getByText("Part 2 opens once you turn in Part 1.")).toBeVisible();
  },
};

/** Whoever owned the backend left, and it still isn't CTP's. A TA is told too. */
export const BackendWithoutOwner: Story = {
  tags: ["!design-system"],
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview {...maya} weeks={null} own={ownPages(["TA"], viewer())} backendNotices={{ partner: null, staff: false, other: true }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Someone other than CTP owns the model backend your key uses\. They may be able to read what you send and the answers/)).toBeVisible();
  },
};

/** Someone on staff owns the backend their key uses. It doesn't say who. */
export const StaffBackend: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} backendNotices={{ partner: null, staff: true, other: false }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Someone on staff owns the model backend your key uses\. They may be able to read what you send and the answers/)).toBeVisible();
  },
};

/** An EPL partner owns the backend their key uses, so they're told what that partner sees. */
export const PartnerPays: Story = {
  render: () => (
    <On page="/me/ai">
      <PartnerNotice since="2027-03-02" named />
      <HelpUseSection now={now} use={{ own: true, limits: [{ name: "Hints", times: [], quota: quotaOf({ limit: 12, used: 0, start: new Date("2027-02-10T05:00:00Z"), end: new Date("2027-02-11T05:00:00Z"), now, since: undefined }) }], tokens: [], voice: [], code: null, models: null }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/An EPL partner owns the model backend your key uses\. They can see your name and that you've used it since Mar 2, 2027/)).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 2, name: "Your AI help" })).toBeVisible();
  },
};

const frame = { pages: ALL, current: "/me/advancement" as const };
const badges = [
  { kind: "LEVEL" as const, label: "FE2", picture: "/badges/fe2.webp", shown: true },
  { kind: "DEVOPS" as const, label: "DevOps", picture: "/badges/devops.webp", shown: false },
];
const cell = (state: CellState, of = 3, done = of): Cell => ({ state, of, done, late: state === "late" ? 1 : 0, missing: state === "missing" ? of - done : 0 });
const claims: Claims = {
  agents: { text: "I asked before I built anything, and it changed my plan.", link: "", picked: [{ from: "interview", turns: [{ who: "You", text: "Do two people with the same name count as one?" }, { who: "Interviewer", text: "Good question. They don't." }] }] },
  execution: { text: "I found a bug before it went out.", link: "https://example.com/pull/7" },
  ownership: { text: "I turned “add search” into four issues before anyone wrote code.", link: "https://example.com/issues/12" },
  collaboration: { text: "I paired twice this week. Next I want to lead a review.", link: "" },
  kudos: { noOne: true, people: [] },
};
const advancement: OwnAdvancement = {
  hasRoles: true,
  roles: [
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 3, weeks: [7, 8], role: "DEVOPS", is: "on now", going: "You can still earn it. One good week is enough.", why: null, checks: [{ goal: "Main is green when your Week 7 class starts", now: "It was red.", is: "missed" }, { goal: "Main is green when your Week 8 class starts", now: "Main is green now. Class starts on Friday, March 26 at 3:00 PM.", is: "so far" }], given: false, has: false },
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 2, weeks: [5, 6], role: "TPM", is: "met", why: null, going: null, checks: [{ goal: "Your team finishes its Week 5 milestone", now: "3 of 3 features done.", is: "done" }], given: false, has: false },
    { userId: "maya", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 1, weeks: [3, 4], role: "PLATFORM", is: "not counted", going: null, why: "This one is for teams that share a repo. Yours has one of its own, so no other team uses the code in it.", checks: [], given: false, has: false },
  ],
  section: "Friday 3:00 PM",
  level: 2,
  ladder: true,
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
  gave: [{ sprint: 1, weeks: [3, 4], is: "given" }, { sprint: 2, weeks: [5, 6], is: "open" }],
  semesters: [
    {
      semesterId: "spring",
      name: "C12, Spring",
      track: "Web development",
      entries: [{ submissionId: "e2", week: 2, claims, feedback: { ...NO_FEEDBACK, execution: { words: "", feedback: { accepted: true, notYet: false, level: null, note: "You found it before it went out, and the link shows how.", at: "2027-02-13T15:00:00.000Z", changed: false } }, collaboration: { words: "", feedback: { accepted: false, notYet: false, level: null, note: "Link a review you gave.", at: "2027-02-13T15:00:00.000Z", changed: false } } } }, { submissionId: "e1", week: 1, claims: { ...claims, collaboration: { text: "My review found a button that did nothing on a phone.", link: "" } }, feedback: NO_FEEDBACK }],
      thanks: [{ submissionId: "k1", from: "Omar Reyes", week: 2, text: "Maya Okafor helped me with reading a failing test, and now I start from the first red line.", seen: true }],
    },
  ],
  entry: "/homework/week/3/self-advocacy",
  standups: [{ semesterId: "spring", sprint: 2, weeks: [5, 6], notes: [{ week: 6, team: "Night Owls", teamId: "owls", open: true, note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: { did: "Drew the tables, and wrote down why.", next: "Search.", inTheWay: "", at: "2027-03-05T21:10:00.000Z", by: null } }, { week: 5, team: "Night Owls", teamId: "owls", open: true, note: { did: "Drew the tables.", next: "Search.", inTheWay: "", at: "2027-03-05T20:10:00.000Z", by: "Ana Lima" }, own: null }] }, { semesterId: "spring", sprint: 0, weeks: [], notes: [{ week: 2, team: "Night Owls", teamId: "owls", open: true, note: null, own: { did: "Drew the tables, and wrote down why.", next: "Search.", inTheWay: "", at: "2027-03-05T21:10:00.000Z", by: null } }] }],
  notes: [{ semesterId: "spring", sprint: 2, weeks: [5, 6], text: "You moved up to FE2.\n\nStill needed for FE3: Ownership.", northStar: "Start a review that your whole team uses.", sentAt: "2027-03-06T15:00:00.000Z" }, { semesterId: "spring", sprint: 1, weeks: [3, 4], text: "Keep going.", northStar: null, sentAt: "2027-02-20T15:00:00.000Z" }],
};

/** What whoever decides about their level sees, for the fellow themselves. */
export const Advancement: Story = {
  render: () => <AdvancementView userId="maya" now={new Date("2027-02-13T00:00:00Z")} frame={frame} badges={badges} own={advancement} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your advancement" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Write this week's entry" })).toHaveAttribute("href", "/homework/week/3/self-advocacy");
    // This page isn't only theirs, and says so.
    await expect(canvas.queryByText(/^Only you can open this page/)).toBeNull();
    await expect(canvas.getByText(/^Your instructors and CTP staff can see this page, and your TAs see parts of it/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Levels" })).getAllByRole("listitem").map((level) => level.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
    await expect(canvas.getByText(/the homework count paused there/)).toBeVisible();
    await expect(canvas.getByText(/reading a failing test/)).toBeVisible();
    await expect(canvas.getByRole("article", { name: "After Sprint 2" })).toHaveTextContent("Still needed for FE3: Ownership.");
    await expect(canvas.getByText("Read the one before")).toBeVisible();
    const standups = within(canvas.getByRole("region", { name: "Sprint 2" }));
    await expect(standups.getByText("You wrote this on March 5")).toBeVisible();
    await expect(standups.getAllByText("Ana Lima wrote this on March 5")).toHaveLength(2);
    // Each week opens its own notes.
    await expect(standups.getByRole("link", { name: "Change your version for Week 6" })).toHaveAttribute("href", "/me/sprint/standup?team=owls&week=6");
    await expect(standups.getByRole("link", { name: "Write your own version for Week 5" })).toHaveAttribute("href", "/me/sprint/standup?team=owls&week=5");
    await expect(canvas.getByText("Show the sprint before")).toBeVisible();
    await expect(canvas.getByText("Unexcused absence")).toBeVisible();
    // Every class is in the table, and only what they can ask about is under it.
    await expect(within(canvas.getByRole("region", { name: "Table of weeks" })).getByText("Not marked")).toBeVisible();
    await expect(canvas.getByText("Camera 86%")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Classes you missed, and excuses" })).getAllByRole("listitem")).toHaveLength(1);
    await expect(canvas.getAllByRole("button", { name: /^Ask to be excused/ })).toHaveLength(1);
    await expect(canvas.getAllByText(/^Accepted as evidence/)[0]).toBeVisible();
    await expect(canvas.getByText("2 claims, 1 accepted")).toBeVisible();
    await expect(canvas.getByText(/A claim is always for your next level\./)).toBeVisible();
    await expect(canvas.getByText("Pull requests, reviews and issues don't count here. Link the ones that matter in your entry.")).toBeVisible();
    await expect(canvas.getAllByText("Link a review you gave.")[0]).toBeVisible();
    await expect(canvas.getByText("Weeks 3 and 4. Given")).toBeVisible();
    await userEvent.click(canvas.getByText("Read all 2 weeks"));
    await expect(canvas.getByText("My review found a button that did nothing on a phone.")).toBeVisible();
    await userEvent.click(canvas.getByText(/^Badges on your profile:/));
    await userEvent.click(canvas.getByRole("switch", { name: "Show DevOps on my profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalled());
  },
};

/** The first day: a level, and nothing counted yet. */
export const AdvancementNothingYet: Story = {
  render: () => <AdvancementView userId="maya" now={new Date("2027-02-13T00:00:00Z")} frame={frame} badges={badges.slice(0, 1)} own={{ ...advancement, level: 1, weeks: [], classes: [], notes: [], standups: [], gave: [], semesters: [], entry: null }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No homework is out yet this semester.")).toBeVisible();
  },
};

/** Someone who was never a fellow can have a role badge. They aren't on the ladder, so there's no level. */
export const AdvancementWithoutLevel: Story = {
  tags: ["!design-system"],
  render: () => <AdvancementView userId="maya" now={new Date("2027-02-13T00:00:00Z")} frame={frame} badges={badges.slice(1)} own={{ ...advancement, section: null, level: 1, weeks: [], classes: [], notes: [], standups: [], semesters: [], entry: null }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("list", { name: "Levels" })).toBeNull();
    await userEvent.click(canvas.getByText(/^Badges on your profile:/));
    await expect(canvas.getByRole("switch", { name: "Show DevOps on my profile" })).toBeVisible();
  },
};

/** Someone with more than one role sees each of them. Being an instructor comes from their section. */
export const SeveralRoles: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview own={ownPages(["STAFF", "INSTRUCTOR"], viewer("INSTRUCTOR"), [{ slug: "friday", name: "Friday 3:00 PM", count: 2 }], [{ id: "c4", week: 4, section: null, count: 3 }])} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Waiting for you"]);
    await expect(canvas.getByRole("link", { name: "2 flagged to share, Friday 3:00 PM" })).toBeVisible();
  },
};

export const Partner: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview own={ownPages(["EPL_PARTNER"], viewer())} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement).not.toHaveTextContent(/homework/i);
  },
};

/** They can read what they turned in, and there's nothing left to do. */
export const Dropped: Story = {
  render: () => (
    <On page="/me" pages={DROPPED}>
      <Overview {...maya} weeks={null} own={ownPages(["FELLOW"], { ...viewer("FELLOW"), droppedOut: true })} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^You're not in a cohort right now/)).toBeVisible();
    await expect(canvas.queryAllByRole("link").map((link) => link.getAttribute("href"))).not.toContain("/homework");
  },
};
export const DroppedHomework: Story = {
  render: () => (
    <On page="/me/homework" pages={DROPPED}>
      <HomeworkFeed feed={{ own: true, dropped: true, todo: [], items: [{ ...turnedIn, href: "/homework/review/a" }] }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "To do" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "The longest name on the list" })).toHaveAttribute("href", "/homework/review/a");
  },
};

/** A link to a part of the page as it was before goes on to that part's own page. */
export const OldLink: Story = {
  render: () => <MovedParts parts={oldParts(ALL, viewer("FELLOW"))} />,
  play: async () => {
    try {
      window.location.hash = "teams";
      window.location.hash = "badges";
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/me/advancement"));
      await expect(routerMock.replace).not.toHaveBeenCalledWith("/me/teams");
    } finally {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  },
};
