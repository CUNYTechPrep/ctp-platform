import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SectionGrid } from "@/components/homework/section-grid";
import type { GridCell } from "@/lib/homework/review";

const due = new Date("2027-02-05T20:00:00Z");
const cell = (progress: GridCell["progress"], id: string | null = null): GridCell => ({ progress, submissionId: id, submittedAt: null, noOneHelped: false });

const meta = {
  title: "Homework/SectionGrid",
  component: SectionGrid,
  args: {
    grid: {
      section: { id: "s", name: "Friday 3:00 PM", slug: "friday", cohortId: "c" },
      weeks: [1],
      columns: [
        { itemId: "a", week: 1, title: "The longest name on the list", sheetHeading: "W1 Problem 1: longest name", due },
        { itemId: "b", week: 1, title: "Which plants are thirsty?", sheetHeading: "W1 Problem 2: thirsty plants", due },
        { itemId: "c", week: 1, title: "Holding a library book", sheetHeading: "W1 Exercise: library holds", due },
        { itemId: "d", week: 1, title: "Self-advocacy, week 1", sheetHeading: "W1 Self-advocacy", due },
      ],
      rows: [
        { memberId: "1", name: "Maya Okafor", signedIn: true, settled: 3, pastDue: 0, cells: [cell("turned-in", "1a"), cell("turned-in-late", "1b"), cell("started", "1c"), { ...cell("turned-in", "1d"), noOneHelped: true }] },
        { memberId: "2", name: "example-new-fellow", signedIn: false, settled: 0, pastDue: 0, cells: [cell("not-started"), cell("not-started"), cell("not-started"), cell("not-started")] },
        { memberId: "3", name: "Theo Brandt", signedIn: true, settled: 1, pastDue: 1, cells: [cell("excused"), cell("excuse-asked"), cell("past-due"), cell("not-started")] },
      ],
      excuses: [],
    },
  },
} satisfies Meta<typeof SectionGrid>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Maya Okafor, Which plants are thirsty?: Turned in late" })).toHaveAttribute("href", "/homework/review/1b");
    // Nothing to open where nothing was started.
    await expect(canvas.getAllByRole("link")).toHaveLength(4);
    await expect(canvas.getByText("3 of 4")).toBeVisible();
    // Quiet, next to the badge, and never late or wrong.
    await expect(canvas.getByText("No one helped")).toBeVisible();
    await expect(canvas.getByText("No one helped").closest("td")).toHaveTextContent(/^Turned in\s*No one helped$/);
    await expect(canvas.getByText("1 past due")).toBeVisible();
  },
};
