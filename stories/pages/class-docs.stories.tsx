import type { Meta, StoryObj } from "@storybook/react-vite";
import { page as browser } from "vitest/browser";
import { expect, waitFor, within } from "storybook/test";

import { ClassPageView } from "../../app/class-docs/[page]/class-page-view";
import { Elsewhere, NoPlace, type FrameProps, type Picks } from "../../app/class-docs/docs-frame";
import { ShowView } from "../../app/syllabus/show/show-view";
import { SyllabusView } from "../../app/syllabus/syllabus-view";
import { lineOf } from "../../lib/class-docs/line";
import { pageFrom } from "../../lib/class-docs/parts";
import type { SyllabusWeek } from "../../lib/class-docs/service";
import type { HomeworkWeek } from "../../lib/homework/fellow";

const at = (day: string) => new Date(`${day}T20:00:00.000Z`);
const NOW = at("2027-02-20");
// Two weeks without class after week 3.
const CLASSES = ["2027-02-05", "2027-02-12", "2027-02-19", "2027-03-12", "2027-03-19"].map((day, index) => ({ week: index + 1, startsAt: at(day) }));
const line = (now: Date) => lineOf(CLASSES, [], now, 0);
const open: SyllabusWeek = { week: 3, at: at("2027-02-19"), inPerson: true, sprint: "Sprint 1, week 1 of 2", text: { title: "Planning a lemonade stand", body: "The first sprint starts.\n\n- **Planning:** what sells first?\n- Read [how teams work](/docs/your-team)", speakers: ["Wren Sample", "Ollie Madeup"], dates: ["Monday, February 22, your idea is due"], links: [{ text: "Slides", href: "https://example.com/slides" }, { text: "How teams work", href: "/docs/your-team" }], notes: ["We're in the room with the round tables."], draft: false } };
const item = (slug: string, title: string, progress: HomeworkWeek["items"][number]["progress"]): HomeworkWeek["items"][number] => ({ slug, title, kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false, optional: false });
const homework: HomeworkWeek = { week: 3, due: at("2027-03-12"), current: true, waiting: [], items: [item("menu", "A menu for the stand", "turned-in"), item("cups", "Counting cups", "not-started")] };
const frame: FrameProps = { sets: ["help", "docs", "class"], inSection: "", picks: [] };
const sections = { label: "Section", options: [{ href: "/syllabus?section=friday", text: "Friday 3:00 PM", current: true }, { href: "/syllabus?section=tuesday", text: "Tuesday 6:30 PM", current: false }] };

const meta = {
  title: "Pages/Syllabus and class docs",
  component: SyllabusView,
  args: { picks: [], description: "Web dev, Example term. Your section meets Friday 3:00 PM.", syllabus: { line: line(NOW), drafts: [], open }, homework, showProgress: true, inHomework: "", hrefOf: (week: number) => `/syllabus?week=${week}`, showHref: null, now: NOW },
  parameters: { pathname: "/syllabus" },
} satisfies Meta<typeof SyllabusView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A fellow's own section, on this week, with whether they turned each thing in. */
export const Syllabus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Week 3: Planning a lemonade stand" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Week 3.*You are here/ })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: /Week 5/ })).toHaveAttribute("href", "/syllabus?week=5");
    await expect(canvas.getByText(/^The next class is Week 4, .*, after 2 weeks off\.$/)).toBeVisible();
    await expect(canvas.getByText("Turned in")).toBeVisible();
    await expect(canvas.getByText("Speakers")).toBeVisible();
    await expect(canvas.getByText("Ollie Madeup")).toBeVisible();
    await expect(canvas.getByText("Monday, February 22, your idea is due")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Slides" })).toHaveAttribute("target", "_blank");
    await expect(canvas.getByRole("link", { name: /Counting cups/ })).toHaveAttribute("href", "/homework/week/3/cups");
    await expect(canvas.queryByRole("link", { name: "Show full screen" })).toBeNull();
  },
};

/** An instructor also gets drafts, the view for class, and the lines of the file that can't be read. */
export const DraftOfAnInstructor: Story = {
  args: { picks: [sections], syllabus: { line: line(NOW), drafts: [3], open: { ...open, text: { ...open.text!, draft: true } } }, problems: [{ line: 12, message: "There's nothing after \"Speaker:\"." }], showProgress: false, showHref: "/syllabus/show" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Only the instructors of your track see this/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Show full screen" })).toHaveAttribute("href", "/syllabus/show");
    await expect(canvas.getByRole("alert")).toHaveTextContent("Line 12: There's nothing after \"Speaker:\".");
    await expect(canvas.queryByText("Turned in")).toBeNull();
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

export const WithoutASection: Story = { render: () => <NoPlace title="Syllabus" /> };

/** Their track has no syllabus yet. There's no link to this page then, but someone can still have its address. */
export const NoSyllabusYet: Story = {
  render: () => <NoPlace title="Syllabus" noneYet />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "There's no syllabus for your track yet" })).toBeVisible();
  },
};

/** A track whose syllabus is a document somewhere else. */
export const InAnotherDocument: Story = {
  render: () => <Elsewhere picks={[]} track="DATA_SCIENCE" link="https://example.com/syllabus" />,
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "Open the syllabus" });
    await expect(link).toHaveAttribute("href", "https://example.com/syllabus");
    await expect(link).toHaveAttribute("target", "_blank");
  },
};

const show = (picks: Picks) => <ShowView sectionName="Friday 3:00 PM" picks={picks} syllabus={{ line: line(NOW), open }} homework={{ due: homework.due, items: homework.items.map(({ slug, title, kind, quiz }) => ({ slug, title, kind, quiz })) }} hrefOf={(week) => `/syllabus/show?week=${week}`} backHref="/syllabus" />;

/** On the screen in class. Nothing in it is about one fellow. */
export const InClass: Story = {
  render: () => show([sections]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Week 3: Planning a lemonade stand" })).toBeVisible();
    const near = within(canvas.getByRole("navigation", { name: "Previous and next week" }));
    await expect(near.getByRole("link", { name: "Week 2" })).toHaveAttribute("href", "/syllabus/show?week=2");
    await expect(near.getByRole("link", { name: "Week 4" })).toHaveAttribute("href", "/syllabus/show?week=4");
    await expect(canvas.getByText("Counting cups")).toBeVisible();
    await expect(canvasElement.textContent).not.toMatch(/turned in|not started|missing|excused/i);
    await expect(canvasElement.querySelector("[data-plain-screen]")).not.toBeNull();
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
    await expect(within(canvas.getByRole("navigation", { name: "Class docs" })).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/class-docs/homework-guide", "/class-docs/ladder", "/class-docs/interview-prep"]);
    await expect(canvas.getByRole("link", { name: "Advancement" })).toHaveAttribute("href", "/me/advancement");
  },
};

/** A fellow without a section has no link to the class docs, and can still have the address of one. */
export const DocsWithoutASection: Story = { tags: ["!design-system"], render: () => <NoPlace title="Class docs" sets={["help", "docs"]} /> };

export const GuideOfAnInstructor: Story = {
  render: () => <ClassPageView frame={frame} page={pageFrom("homework-guide")!} description="Web dev, Example term." text={{ body: "## Each week\n\n1. Open [Homework](/homework)\n2. Turn it in", draft: true }} ownLevel={false} />,
};
