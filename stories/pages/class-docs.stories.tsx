import type { Meta, StoryObj } from "@storybook/react-vite";
import { page as browser } from "vitest/browser";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { ClassPageView } from "../../app/class-docs/[page]/class-page-view";
import { NoPlace, type FrameProps } from "../../app/class-docs/docs-frame";
import { ShowView } from "../../app/class-docs/show/show-view";
import { SyllabusView } from "../../app/class-docs/syllabus-view";
import { TextEditor } from "../../app/class-docs/text-editor";
import { lineOf } from "../../lib/class-docs/line";
import { NOTHING, pageFrom, type SavedText, type SaveInput } from "../../lib/class-docs/parts";
import type { SyllabusWeek } from "../../lib/class-docs/service";
import type { HomeworkWeek } from "../../lib/homework/fellow";

const at = (day: string) => new Date(`${day}T20:00:00.000Z`);
const NOW = at("2027-02-20");
// Two weeks without class after week 3.
const CLASSES = ["2027-02-05", "2027-02-12", "2027-02-19", "2027-03-12", "2027-03-19"].map((day, index) => ({ week: index + 1, startsAt: at(day) }));
const line = (now: Date) => lineOf(CLASSES, [], now, 0);
const open: SyllabusWeek = { week: 3, at: at("2027-02-19"), inPerson: true, sprint: "Sprint 1, week 1 of 2", text: { title: "Planning a lemonade stand", body: "The first sprint starts.\n\n- **Planning:** what sells first?\n- Read [how teams work](/docs/your-team)", speaker: "Wren Sample", note: "We're in the room with the round tables.", draft: false } };
const item = (slug: string, title: string, progress: HomeworkWeek["items"][number]["progress"]): HomeworkWeek["items"][number] => ({ slug, title, kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false });
const homework: HomeworkWeek = { week: 3, due: at("2027-03-12"), current: true, waiting: [], items: [item("menu", "A menu for the stand", "turned-in"), item("cups", "Counting cups", "not-started")] };
const frame: FrameProps = { sets: ["platform", "development", "class"], inSection: "", picks: [] };
const sections = { label: "Section", options: [{ href: "/class-docs?section=friday", text: "Friday 3:00 PM", current: true }, { href: "/class-docs?section=tuesday", text: "Tuesday 6:30 PM", current: false }] };

const meta = {
  title: "Pages/Class docs",
  component: SyllabusView,
  args: { frame, description: "Web dev, Example term. Your section meets Friday 3:00 PM.", syllabus: { line: line(NOW), drafts: [], open }, homework, showProgress: true, inHomework: "", hrefOf: (week: number) => `/class-docs?week=${week}`, editHref: null, showHref: null, now: NOW },
  parameters: { pathname: "/class-docs" },
} satisfies Meta<typeof SyllabusView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A fellow's own section, on this week, with whether they turned each thing in. */
export const Syllabus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Week 3: Planning a lemonade stand" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Week 3.*You are here/ })).toHaveAttribute("aria-current", "step");
    await expect(canvas.getByRole("link", { name: /Week 5/ })).toHaveAttribute("href", "/class-docs?week=5");
    await expect(canvas.getByText(/^The next class is Week 4, .*, after 2 weeks off\.$/)).toBeVisible();
    await expect(canvas.getByText("Turned in")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Counting cups/ })).toHaveAttribute("href", "/homework/week/3/cups");
    await expect(canvas.getByRole("link", { name: "Class docs" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.queryByRole("link", { name: /Edit|Write|Show in class/ })).toBeNull();
  },
};

/** An instructor also gets drafts, the editor and the view for class. */
export const DraftOfAnInstructor: Story = {
  args: { frame: { ...frame, picks: [sections] }, syllabus: { line: line(NOW), drafts: [3], open: { ...open, text: { ...open.text!, draft: true } } }, showProgress: false, editHref: "/class-docs/weeks/3/edit", showHref: "/class-docs/show" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Only the instructors of your track see this/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Edit this week" })).toHaveAttribute("href", "/class-docs/weeks/3/edit");
    await expect(canvas.getByRole("link", { name: "Show in class" })).toHaveAttribute("href", "/class-docs/show");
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

export const WithoutASection: Story = { render: () => <NoPlace sets={["platform", "class"]} /> };

const show = (picks: FrameProps["picks"]) => <ShowView sectionName="Friday 3:00 PM" picks={picks} syllabus={{ line: line(NOW), open }} homework={{ due: homework.due, items: homework.items.map(({ slug, title, kind, quiz }) => ({ slug, title, kind, quiz })) }} hrefOf={(week) => `/class-docs/show?week=${week}`} backHref="/class-docs" />;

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
  render: () => <ClassPageView frame={frame} page={pageFrom("ladder")!} description="Web dev, Example term." text={null} editHref={null} ownLevel />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Nothing is written here yet/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Advancement" })).toHaveAttribute("href", "/me/advancement");
    await expect(canvas.queryByRole("link", { name: "Write this page" })).toBeNull();
  },
};

export const GuideOfAnInstructor: Story = {
  render: () => <ClassPageView frame={frame} page={pageFrom("homework-guide")!} description="Web dev, Example term." text={{ body: "## Each week\n\n1. Open [Homework](/homework)\n2. Turn it in", draft: true }} editHref="/class-docs/homework-guide/edit" ownLevel={false} />,
};

const words = { ...NOTHING, title: "Paper boats", body: "Fold one.", sections: [] };
const saved: SavedText = { version: 2, savedBy: "Priya Nair", savedAt: "2027-02-18T15:00:00.000Z", words };
let theirs: SavedText | null = null;
const api = createFetchStub(() => jsonResponse({}));
const sent = () => (api.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as SaveInput);
const editor = (part: SaveInput["part"], name: string) => (
  <TextEditor of={{ semesterId: "term", track: "WEB_DEV" }} part={part} name={name} about="Web dev, Example term." saved={saved} sections={part.kind === "WEEK" ? [{ id: "fri", name: "Friday 3:00 PM" }, { id: "tue", name: "Tuesday 6:30 PM" }] : []} backHref="/class-docs" />
);
const answer = (other: SavedText | null) => () => {
  theirs = other;
  const stop = api.install();
  // Like the server: a version that isn't the newest gets what's there, and saves nothing.
  api.spy.mockImplementation(async (_input, init) => {
    const input = JSON.parse(String(init?.body)) as SaveInput;
    const newest = theirs?.version ?? saved.version;
    if (input.expected !== newest) return jsonResponse({ error: "conflict", message: "", saved: theirs }, 409);
    return jsonResponse({ saved: { version: newest + 1, savedBy: "Sol Reyes", savedAt: "2027-02-18T16:00:00.000Z", words: input.words } });
  });
  return stop;
};

/** Writes a week, with another speaker for one section, and lets the class see it. */
export const EditingAWeek: Story = {
  render: () => editor({ kind: "WEEK", week: 4 }, "Week 4"),
  beforeEach: answer(null),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const save = canvas.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await userEvent.click(canvas.getByRole("switch", { name: "The class can see it" }));
    await userEvent.clear(canvas.getByLabelText("Title"));
    await userEvent.click(save);
    // The error is next to its box, and nothing was sent.
    await expect(canvas.getByRole("alert")).toHaveTextContent("Write a title before the class can see this week.");
    await expect(canvas.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    await expect(sent()).toHaveLength(0);
    await userEvent.type(canvas.getByLabelText("Title"), "Paper kites");
    await userEvent.type(canvas.getByLabelText("Text"), "{enter}{enter}## Bring string");
    await expect(canvas.getByRole("heading", { name: "Bring string" })).toBeVisible();
    await userEvent.type(canvas.getByLabelText("Another speaker for Tuesday 6:30 PM"), "Ollie Madeup");
    await userEvent.click(save);
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Saved. The class can see it."));
    await expect(sent()[0]).toMatchObject({ part: { kind: "WEEK", week: 4 }, expected: 2, words: { title: "Paper kites", published: true } });
    await expect(save).toBeDisabled();
  },
};

/** Somebody else saved in the meantime. Nobody's words are lost: theirs show up, and mine stay in the boxes. */
export const SavedBySomeoneElse: Story = {
  render: () => editor({ kind: "WEEK", week: 4 }, "Week 4"),
  beforeEach: answer({ version: 3, savedBy: "Priya Nair", savedAt: "2027-02-18T15:30:00.000Z", words: { ...words, title: "Paper planes", body: "Throw one." } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = canvas.getByLabelText("Text");
    await userEvent.type(text, " Float it.");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Priya Nair saved this while you were writing" })).toHaveFocus());
    await expect(text).toHaveValue("Fold one. Float it.");
    await userEvent.click(canvas.getByRole("button", { name: "Add it under mine" }));
    await expect(text).toHaveValue("Fold one. Float it.\n\nThrow one.");
    await userEvent.click(canvas.getByRole("button", { name: "Save mine over theirs" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Saved as a draft."));
    await expect(sent().map(({ expected }) => expected)).toEqual([2, 3]);
    // The title they had is still there to take.
    await expect(canvas.getByRole("heading", { name: "What you saved over" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Use theirs: Title" }));
    await expect(canvas.getByLabelText("Title")).toHaveValue("Paper planes");
  },
};

/** Leaving with words that aren't saved asks first. */
export const LeavingUnsaved: Story = {
  render: () => editor({ kind: "INTERVIEW_PREP", week: 0 }, "Interview prep"),
  beforeEach: answer(null),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.type(canvas.getByLabelText("Text"), " More.");
    await userEvent.click(canvas.getByRole("link", { name: "Interview prep" }));
    await expect(ask).toHaveBeenCalledOnce();
    await expect(canvas.getByLabelText("Text")).toHaveValue("Fold one. More.");
  },
};
