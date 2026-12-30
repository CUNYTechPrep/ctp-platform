import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { OwnWeeks, StillOpen } from "@/components/homework/own-weeks";
import type { HomeworkWeek, WeekItem } from "@/lib/homework/fellow";

const item = (slug: string, title: string, progress: WeekItem["progress"], more: Partial<WeekItem> = {}): WeekItem => ({ slug, title, kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false, optional: false, ...more });
const weeks: HomeworkWeek[] = [
  { week: 3, due: new Date("2027-02-19T20:00:00Z"), current: true, waiting: [], items: [item("coat-check", "Coat check", "started", { kind: "WRITING" }), item("line-up", "Line up", "turned-in")] },
  { week: 2, due: new Date("2027-02-12T20:00:00Z"), current: false, waiting: [], items: [item("library-hold", "Holding a library book", "past-due", { kind: "WRITING", startedLate: true }), item("warm-up", "Warm-up quiz", "past-due", { kind: "QUESTIONS", quiz: true })] },
  { week: 1, due: new Date("2027-02-05T20:00:00Z"), current: false, waiting: [], items: [item("longest-name", "The longest name on the list", "past-due"), item("watch-the-talk", "Watch the talk", "excused", { kind: "TICK" })] },
];

/** A fellow's homework: what's past due from any week, then the weeks, with the finished ones as one line. */
const meta = {
  title: "Homework/OwnWeeks",
  component: OwnWeeks,
  args: { weeks },
  render: ({ weeks }) => (
    <div className="grid max-w-3xl gap-10">
      <StillOpen weeks={weeks} />
      <OwnWeeks weeks={weeks} />
    </div>
  ),
} satisfies Meta<typeof OwnWeeks>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = within(canvas.getByRole("region", { name: "Still open" }));
    // The oldest is first, and a quiz that's over isn't there.
    await expect(open.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/homework/week/1/longest-name", "/homework/week/2/library-hold"]);
    await expect(open.getByText(/Started, not turned in\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Coat check" })).toBeVisible();
    await expect(canvas.getByText("Watch the talk")).not.toBeVisible();
    await userEvent.click(canvas.getByRole("heading", { name: "Week 1" }));
    await expect(canvas.getByText("Watch the talk")).toBeVisible();
  },
};

/** Something they turned in is picked to share. The folded week says so. */
export const PickedToShare: Story = {
  args: { weeks: [{ ...weeks[0]!, items: [item("coat-check", "Coat check", "turned-in", { shared: true }), item("line-up", "Line up", "turned-in")] }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Picked to share in class: Coat check")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Coat check" })).not.toBeVisible();
  },
};

export const NothingPastDue: Story = {
  args: { weeks: weeks.slice(0, 1) },
  play: async ({ canvasElement }) => expect(within(canvasElement).queryByRole("region", { name: "Still open" })).toBeNull(),
};
