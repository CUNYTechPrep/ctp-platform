import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SectionGrid } from "@/components/homework/section-grid";
import type { GridCell, SectionGrid as Grid } from "@/lib/homework/review";

const due = new Date("2027-02-05T20:00:00Z");
const cell = (progress: GridCell["progress"], id: string | null = null): GridCell => ({ progress, optional: false, submissionId: id, submittedAt: null, score: null, noOneHelped: false, flagged: false, feedback: null });

const grid: Grid = {
  section: { id: "s", name: "Friday 3:00 PM", slug: "friday", cohortId: "c", semesterId: "c", track: "WEB_DEV", mayAnswer: true },
  weeks: [1],
  week: 1,
  columns: [
    { itemId: "a", slug: "item-a", week: 1, quiz: false, title: "The longest name on the list", interviewPrep: false, sheetHeading: "W1 Problem 1: longest name", due },
    { itemId: "b", slug: "item-b", week: 1, quiz: false, title: "Which plants are thirsty?", interviewPrep: false, sheetHeading: "W1 Problem 2: thirsty plants", due },
    { itemId: "c", slug: "item-c", week: 1, quiz: false, title: "Holding a library book", interviewPrep: false, sheetHeading: "W1 Exercise: library holds", due },
    { itemId: "d", slug: "item-d", week: 1, quiz: false, title: "Self-advocacy, week 1", interviewPrep: false, sheetHeading: "W1 Self-advocacy", due },
  ],
  rows: [
    { memberId: "1", noOneTwice: true, noneAccepted: [3, 4], name: "Maya Okafor", signedIn: true, left: false, settled: 3, open: 4, pastDue: 0, cells: [{ ...cell("turned-in", "1a"), flagged: true }, cell("turned-in-late", "1b"), cell("started", "1c"), { ...cell("turned-in", "1d"), noOneHelped: true, feedback: { is: "none" } }] },
    { memberId: "2", noOneTwice: false, noneAccepted: null, name: "example-new-fellow", signedIn: false, left: false, settled: 0, open: 4, pastDue: 0, cells: [cell("not-started"), cell("not-started"), cell("not-started"), cell("not-started")] },
    { memberId: "3", noOneTwice: false, noneAccepted: null, name: "Theo Brandt", signedIn: true, left: false, settled: 1, open: 4, pastDue: 1, cells: [cell("excused"), cell("excuse-asked"), cell("past-due"), cell("not-started")] },
  ],
  excuses: [],
};

const meta = {
  title: "Homework/SectionGrid",
  component: SectionGrid,
  args: { grid },
} satisfies Meta<typeof SectionGrid>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Maya Okafor, Which plants are thirsty?: Turned in late" })).toHaveAttribute("href", "/homework/review/1b");
    await expect(canvas.getByRole("link", { name: "Maya Okafor, The longest name on the list: Turned in, flagged to share in class" })).toBeVisible();
    // One heading for the week, over its four items.
    await expect(canvas.getAllByText("Week 1")).toHaveLength(1);
    await expect(canvas.getByRole("columnheader", { name: /^Week 1\s*Due Fri, Feb 5/ })).toHaveAttribute("colspan", "4");
    await expect(canvas.getByRole("link", { name: "Holding a library book" })).toHaveAttribute("href", "/homework/week/1/item-c?section=friday");
    // The whole cell opens the work, and not only its badge.
    const work = canvas.getByRole("link", { name: "Maya Okafor, Which plants are thirsty?: Turned in late" });
    work.scrollIntoView({ block: "center", inline: "center" });
    const box = work.closest("td")!.getBoundingClientRect();
    await expect(work.contains(document.elementFromPoint(box.right - 4, box.bottom - 4))).toBe(true);
    // Nothing to open where nothing was started.
    await expect(within(canvas.getAllByRole("rowgroup")[1]!).getAllByRole("link")).toHaveLength(4);
    await expect(canvas.getByText("3 of 4")).toBeVisible();
    // Quiet, next to the badge, and never late or wrong.
    await expect(canvas.getByText("No one helped")).toBeVisible();
    await expect(canvas.getByText("No one helped").closest("td")).toHaveTextContent(/^Turned in\s*No feedback yet\s*No one helped$/);
    // The total is beside the name, before the homework.
    const theo = canvas.getByRole("row", { name: /^Theo Brandt/ });
    await expect(within(theo).getAllByRole("cell")[0]).toHaveTextContent(/^1 of 4/);
    // Under the name on a phone and under the total otherwise, and never both.
    await expect(canvas.getAllByText("1 past due").filter((line) => line.checkVisibility())).toHaveLength(1);
    // Only what needs someone is filled. Every state still has its word and an icon.
    const filled = (text: string) => getComputedStyle(within(theo).getByText(text)).backgroundColor !== "rgba(0, 0, 0, 0)";
    await expect([filled("Excused"), filled("Not started"), filled("Asked to be excused"), filled("Past due")]).toEqual([false, false, true, true]);
    for (const word of ["Excused", "Not started", "Asked to be excused", "Past due"]) await expect(within(theo).getByText(word).querySelector("svg")).not.toBeNull();
  },
};

/** A name opens everything of theirs, for someone who can open it. */
export const NamesOpenTheFellow: StoryObj<typeof meta> = {
  args: { pages: new Map([[grid.rows[0]!.memberId, "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11"]]) },
  play: async ({ canvasElement }) => {
    const names = within(canvasElement).getAllByRole("rowheader");
    await expect(within(names[0]!).getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/fellows/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
    await expect(within(names[1]!).queryByRole("link")).toBeNull();
  },
};

/** How far the feedback on a weekly entry is, for whoever may give it. */
export const Feedback: StoryObj<typeof meta> = {
  args: {
    grid: {
      ...grid,
      columns: grid.columns.slice(3),
      rows: [
        { ...grid.rows[0]!, noOneTwice: false, settled: 1, open: 1, cells: [{ ...cell("turned-in", "1d"), feedback: { is: "given", accepted: 3, of: 4 } }] },
        { ...grid.rows[2]!, settled: 1, open: 1, pastDue: 0, cells: [{ ...cell("turned-in-late", "3d"), feedback: { is: "changed" } }] },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("3 of 4 accepted").closest("td")).toHaveTextContent(/^Turned in/);
    await expect(canvas.getByText("Changed, look again").closest("td")).toHaveTextContent(/^Turned in late/);
  },
};

/** Homework for this section only stays with its TA, also after its fellow moves. */
export const SomeoneMoved: StoryObj<typeof meta> = {
  args: { grid: { ...grid, rows: [...grid.rows, { memberId: "4", noOneTwice: false, noneAccepted: null, name: "Ana Reyes", signedIn: true, left: true, settled: 1, open: 1, pastDue: 0, cells: [cell(null), cell(null), cell("turned-in", "4c"), cell(null)] }] } },
  play: async ({ canvasElement }) => {
    const row = within(within(canvasElement).getByRole("row", { name: /Ana Reyes/ }));
    await expect(row.getByText("Not in this section anymore")).toBeVisible();
    await expect(row.getAllByRole("link")).toHaveLength(1);
    await expect(row.getByText("1 of 1")).toBeVisible();
  },
};

/** Maya and Theo are on a team without a project, so they have to do it. Ana chose to, and Sam didn't. */
export const TwoParts: StoryObj<typeof meta> = {
  args: {
    grid: {
      ...grid,
      weeks: [1, 2],
      week: null,
      columns: [
        { itemId: "p1", slug: "item-p1", week: 1, quiz: false, title: "Notes that go missing", interviewPrep: true, sheetHeading: "W1 Interview Prep Task: Notes that go missing", due },
        { itemId: "p2", slug: "item-p2", week: 2, title: "Two notebooks", quiz: false, interviewPrep: true, sheetHeading: "W2 Interview Prep Task: Two notebooks", due },
      ],
      rows: [
        { memberId: "0", noOneTwice: false, noneAccepted: null, name: "Ana Reyes", signedIn: true, left: false, settled: 0, open: 0, pastDue: 0, cells: [{ ...cell("turned-in", "0a"), optional: true }, { ...cell("not-started"), optional: true }] },
        { memberId: "2", noOneTwice: false, noneAccepted: null, name: "Sam Lee", signedIn: true, left: false, settled: 0, open: 0, pastDue: 0, cells: [{ ...cell("not-started"), optional: true }, { ...cell("waiting"), optional: true }] },
        { memberId: "1", noOneTwice: false, noneAccepted: null, name: "Maya Okafor", signedIn: true, left: false, settled: 1, open: 2, pastDue: 0, cells: [cell("turned-in", "1a"), cell("not-started")] },
        { memberId: "3", noOneTwice: false, noneAccepted: null, name: "Theo Brandt", signedIn: true, left: false, settled: 0, open: 1, pastDue: 1, cells: [cell("past-due"), cell("waiting")] },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("columnheader").slice(0, 4).map((heading) => heading.textContent)).toEqual(["Fellow", "Done, turned in or excused", expect.stringMatching(/^Week 1/), expect.stringMatching(/^Week 2/)]);
    const row = (name: RegExp) => within(canvas.getByRole("row", { name }));
    await expect(row(/Ana Reyes/).getByRole("link", { name: /Turned in, chose to do it/ })).toBeVisible();
    await expect(row(/Ana Reyes/).getByText("Optional")).toBeVisible();
    await expect(row(/Sam Lee/).getAllByText("Optional")).toHaveLength(2);
    await expect(row(/Sam Lee/).queryByText(/Not started|Opens after/)).toBeNull();
    await expect(row(/Theo Brandt/).getAllByText("Required")).toHaveLength(2);
    await expect(canvas.getByText("Opens after Part 1")).toBeVisible();
    await expect(canvas.getByText("0 of 1")).toBeVisible();
    await expect(canvas.getAllByText("1 past due").filter((line) => line.checkVisibility())).toHaveLength(1);
  },
};
