import type { Meta, StoryObj } from "@storybook/react-vite";
import { page as browser } from "vitest/browser";
import { expect, waitFor, within } from "storybook/test";

import { ClassPageView } from "../../app/class-docs/[page]/class-page-view";
import { Elsewhere, NoPlace, type FrameProps } from "../../app/class-docs/docs-frame";
import { ShowView } from "../../app/class-docs/show/show-view";
import { SyllabusView } from "../../app/class-docs/syllabus-view";
import { lineOf } from "../../lib/class-docs/line";
import { pageFrom } from "../../lib/class-docs/parts";
import type { SyllabusWeek } from "../../lib/class-docs/service";
import type { HomeworkWeek } from "../../lib/homework/fellow";

const at = (day: string) => new Date(`${day}T20:00:00.000Z`);
const NOW = at("2027-02-20");
// Two weeks without class after week 3.
const CLASSES = ["2027-02-05", "2027-02-12", "2027-02-19", "2027-03-12", "2027-03-19"].map((day, index) => ({ week: index + 1, startsAt: at(day) }));
const line = (now: Date) => lineOf(CLASSES, [], now, 0);
const open: SyllabusWeek = { week: 3, at: at("2027-02-19"), inPerson: true, sprint: "Sprint 1, week 1 of 2", text: { title: "Planning a lemonade stand", body: "The first sprint starts.\n\n- **Planning:** what sells first?\n- Read [how teams work](/docs/your-team)", speakers: ["Wren Sample", "Ollie Madeup"], dates: ["Monday, February 22, your idea is due"], links: [{ text: "Slides", href: "https://example.com/slides" }, { text: "How teams work", href: "/docs/your-team" }], notes: ["We're in the room with the round tables."], parts: ["Standup", "How to price a cup", "Quiz", "Project time"], draft: false } };
const item = (slug: string, title: string, progress: HomeworkWeek["items"][number]["progress"]): HomeworkWeek["items"][number] => ({ slug, title, kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false, optional: false });
const homework: HomeworkWeek = { week: 3, due: at("2027-03-12"), current: true, waiting: [], items: [item("menu", "A menu for the stand", "turned-in"), item("cups", "Counting cups", "not-started")] };
const frame: FrameProps = { sets: ["platform", "development", "class"], inSection: "", picks: [] };
const sections = { label: "Section", options: [{ href: "/class-docs?section=friday", text: "Friday 3:00 PM", current: true }, { href: "/class-docs?section=tuesday", text: "Tuesday 6:30 PM", current: false }] };

const meta = {
  title: "Pages/Class docs",
  component: SyllabusView,
  args: { frame, description: "Web dev, Example term. Your section meets Friday 3:00 PM.", syllabus: { line: line(NOW), drafts: [], open }, homework, showProgress: true, inHomework: "", hrefOf: (week: number) => `/class-docs?week=${week}`, showHref: null, now: NOW },
  parameters: { pathname: "/class-docs" },
} satisfies Meta<typeof SyllabusView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A fellow's own section, on this week, with whether they turned each thing in. */
export const Syllabus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Week 3: Planning a lemonade stand" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Week 3.*You are here/ })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: /Week 5/ })).toHaveAttribute("href", "/class-docs?week=5");
    await expect(canvas.getByText(/^The next class is Week 4, .*, after 2 weeks off\.$/)).toBeVisible();
    await expect(canvas.getByText("Turned in")).toBeVisible();
    await expect(canvas.getByText("Speakers")).toBeVisible();
    await expect(canvas.getByText("Ollie Madeup")).toBeVisible();
    await expect(canvas.getByText("Monday, February 22, your idea is due")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "In class" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Standup", "How to price a cup", "Quiz", "Project time"]);
    await expect(canvas.queryByText(/doesn't say what this class is made of/)).toBeNull();
    await expect(canvas.getByRole("link", { name: "Slides" })).toHaveAttribute("target", "_blank");
    await expect(canvas.getByRole("link", { name: /Counting cups/ })).toHaveAttribute("href", "/homework/week/3/cups");
    await expect(canvas.getByRole("link", { name: "Class docs" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.queryByRole("link", { name: /Show in class/ })).toBeNull();
  },
};

/** An instructor also gets drafts, the view for class, and the lines of the file that can't be read. */
export const DraftOfAnInstructor: Story = {
  args: { frame: { ...frame, picks: [sections] }, syllabus: { line: line(NOW), drafts: [3], open: { ...open, text: { ...open.text!, draft: true } } }, problems: [{ line: 12, message: "There's nothing after \"Speaker:\"." }], showProgress: false, showHref: "/class-docs/show" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Only the instructors of your track see this/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Show in class" })).toHaveAttribute("href", "/class-docs/show");
    await expect(canvas.getByRole("alert")).toHaveTextContent("Line 12: There's nothing after \"Speaker:\".");
    await expect(canvas.queryByText("Turned in")).toBeNull();
  },
};

/** The week has no line with the parts of its class yet, or one with a typo. An instructor reads how to add it, and everyone else sees no list. */
export const WithoutTheParts: Story = {
  args: { syllabus: { line: line(NOW), drafts: [], open: { ...open, text: { ...open.text!, parts: [] } } }, noParts: true, showProgress: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/doesn't say what this class is made of.*Only instructors get this message/)).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "In class" })).toBeNull();
  },
};

/** Nothing written yet, and before the first class nobody is on the line. */
export const BeforeTheFirstClass: Story = {
  args: { syllabus: { line: line(at("2027-01-20")), drafts: [], open: { week: 1, at: at("2027-02-05"), inPerson: false, sprint: null, text: null } }, homework: null, now: at("2027-01-20") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Nothing is written about this week yet.")).toBeVisible();
    await expect(canvas.getByText(/^The first class is Week 1/)).toBeVisible();
    await expect(canvas.queryByText("You are here")).toBeNull();
  },
};

/** The semester is over, and the weeks can still be read. */
export const Over: Story = {
  args: { syllabus: { line: line(at("2027-06-01")), drafts: [], open: { ...open, week: 5 } }, now: at("2027-06-01") },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^The last class was/)).toBeVisible();
  },
};

export const NoDatesYet: Story = { args: { syllabus: { line: lineOf([], [], NOW, 0), drafts: [], open: null } } };

export const WithoutASection: Story = { render: () => <NoPlace sets={["platform", "class"]} /> };

/** Their track has no syllabus yet. There's no link to this page then, but someone can still have its address. */
export const NoSyllabusYet: Story = {
  render: () => <NoPlace sets={["platform"]} noneYet />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "There's no syllabus for your track yet" })).toBeVisible();
  },
};

/** A track whose syllabus is a document somewhere else. */
export const InAnotherDocument: Story = {
  render: () => <Elsewhere sets={["platform", "class"]} picks={[]} track="DATA_SCIENCE" link="https://example.com/syllabus" />,
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "Open the syllabus" });
    await expect(link).toHaveAttribute("href", "https://example.com/syllabus");
    await expect(link).toHaveAttribute("target", "_blank");
  },
};

const show = (picks: FrameProps["picks"], shown = { line: line(NOW), open }) => <ShowView sectionName="Friday 3:00 PM" picks={picks} syllabus={shown} homework={{ due: homework.due, items: homework.items.map(({ slug, title, kind, quiz }) => ({ slug, title, kind, quiz })) }} hrefOf={(week) => `/class-docs/show?week=${week}`} backHref="/class-docs" />;

/** On the screen in class. Nothing in it is about one fellow. */
export const InClass: Story = {
  render: () => show([sections]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Week 3: Planning a lemonade stand" })).toBeVisible();
    const near = within(canvas.getByRole("navigation", { name: "Previous and next week" }));
    await expect(near.getByRole("link", { name: "Week 2" })).toHaveAttribute("href", "/class-docs/show?week=2");
    await expect(near.getByRole("link", { name: "Week 4" })).toHaveAttribute("href", "/class-docs/show?week=4");
    await expect(canvas.getByText("Counting cups")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "In class" })).getAllByRole("listitem")).toHaveLength(4);
    await expect(canvasElement.textContent).not.toMatch(/turned in|not started|missing|excused/i);
    await expect(canvasElement.querySelector("[data-plain-screen]")).not.toBeNull();
  },
};

const SEMESTER = ["2027-02-05", "2027-02-12", "2027-02-19", "2027-02-26", "2027-03-05", "2027-03-12", "2027-03-19", "2027-03-26", "2027-04-02", "2027-04-09", "2027-04-16", "2027-05-07", "2027-05-14"].map((day, index) => ({ week: index + 1, startsAt: at(day) }));
/** A whole semester and a long class on a small projector: the weeks stay on one row, and the parts are in two columns. */
export const InClassOnAProjector: Story = {
  tags: ["!design-system"],
  render: () => show([], { line: lineOf(SEMESTER, [], NOW, 0), open: { ...open, text: { ...open.text!, parts: ["Standup", "How to price a cup", "Quiz", "Live coding", "Code review", "Retro", "Sprint planning", "Project time"] } } }),
  play: async ({ canvasElement }) => {
    const { innerWidth, innerHeight } = window;
    const canvas = within(canvasElement);
    const tops = (elements: HTMLElement[]) => new Set(elements.map((element) => Math.round(element.getBoundingClientRect().top)));
    try {
      await browser.viewport(1280, 720);
      await waitFor(() => expect(window.innerWidth).toBe(1280));
      const weeks = within(canvas.getByRole("navigation", { name: "Weeks" })).getAllByRole("link");
      await expect(weeks).toHaveLength(13);
      await waitFor(() => expect(tops(weeks).size).toBe(1));
      const parts = within(canvas.getByRole("region", { name: "In class" })).getAllByRole("listitem");
      await expect(new Set(parts.map((part) => Math.round(part.getBoundingClientRect().left))).size).toBe(2);
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(1280);
    } finally {
      await browser.viewport(innerWidth, innerHeight);
    }
  },
};

export const InClassOnAPhone: Story = {
  tags: ["!design-system"],
  render: () => show([]),
  play: async () => {
    const { innerWidth, innerHeight } = window;
    try {
      await browser.viewport(390, 800);
      await waitFor(() => expect(window.innerWidth).toBe(390));
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    } finally {
      await browser.viewport(innerWidth, innerHeight);
    }
  },
};

/** A page nobody wrote yet. A fellow gets a link to their own level. */
export const EmptyLadder: Story = {
  render: () => <ClassPageView frame={frame} page={pageFrom("ladder")!} description="Web dev, Example term." text={null} ownLevel />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Nothing is written here yet/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Advancement" })).toHaveAttribute("href", "/me/advancement");
  },
};

export const GuideOfAnInstructor: Story = {
  render: () => <ClassPageView frame={frame} page={pageFrom("homework-guide")!} description="Web dev, Example term." text={{ body: "## Each week\n\n1. Open [Homework](/homework)\n2. Turn it in", draft: true }} ownLevel={false} />,
};
