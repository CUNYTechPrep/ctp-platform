import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { page as browser } from "vitest/browser";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { DashboardFrame } from "../../app/me/dashboard-frame";
import { Overview, type OverviewProps } from "../../app/me/overview";
import { MovedParts } from "../../components/ctp/moved-parts";
import { PartnerNotice } from "../../components/ctp/partner-notice";
import { HelpUseSection } from "../../components/homework/help-use";
import { HomeworkFeed } from "../../components/homework/homework-feed";
import { Toaster } from "../../components/ui/sonner";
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
    await expect(team.getByRole("link", { name: "Sprint plan and standup notes of Night Owls" })).toHaveAttribute("href", "/me/team");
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

const classNow = { id: "c3", week: 3, section: "Friday 3:00 PM", startsAt: new Date("2027-02-10T20:30:00Z"), over: false, confirmed: false, links: [{ href: "/teaching/attendance/c3", text: "Mark attendance" }, { href: "/class-docs/show?section=friday&week=3", text: "Show the syllabus" }, { href: "/admin/homework/quiz", text: "Open the quiz" }] };
/** On the day of class, what an instructor does then is on top. A TA doesn't have the quiz. */
export const ClassDay: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview {...maya} weeks={null} own={ownPages(["INSTRUCTOR"], viewer("INSTRUCTOR"))} classes={[classNow]} now={now} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const card = within(within(canvasElement).getByRole("region", { name: "Week 3, Friday 3:00 PM" }));
    await expect(card.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Mark attendance", "/teaching/attendance/c3"], ["Show the syllabus", "/class-docs/show?section=friday&week=3"], ["Open the quiz", "/admin/homework/quiz"]]);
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
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/me/advancement/badges"));
      await expect(routerMock.replace).not.toHaveBeenCalledWith("/me/teams");
    } finally {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  },
};
