import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { HomeworkFeed } from "@/components/homework/homework-feed";
import type { FeedItem } from "@/lib/homework/feed";

const at = (day: number) => new Date(`2027-02-${String(day).padStart(2, "0")}T17:00:00Z`);
const item = (itemId: string, rest: Partial<FeedItem>): FeedItem => ({ itemId, week: 1, title: itemId, kind: "CODE", state: "turned-in", at: at(4), href: `/homework/week/1/${itemId}`, shared: null, ...rest });
const items: FeedItem[] = [
  item("a", { week: 2, title: "Tables for a vet's office", kind: "WRITING", state: "excuse-asked", at: at(9) }),
  item("b", { title: "Which plants are thirsty?", state: "turned-in-late", at: at(6) }),
  item("c", { title: "Self-advocacy, week 1", kind: "ENTRY", at: at(4) }),
  item("d", { title: "The longest name on the list", at: at(3), shared: { note: "Talk about why you kept the first one when two names tie." } }),
  item("e", { title: "Holding a library book", kind: "WRITING", state: "not-excused", at: at(2), href: null }),
  item("f", { title: "Tidy notes, part 1", kind: "REPO", state: "excused", at: at(1) }),
];

const todo: FeedItem[] = [
  item("g", { title: "Water the ferns", state: "past-due", startedLate: true, at: at(5) }),
  item("h", { week: 2, title: "Coat check", kind: "WRITING", state: "started", at: at(12) }),
  item("i", { week: 2, title: "Self-advocacy, week 2", kind: "ENTRY", state: "not-started", at: at(12) }),
  item("j", { week: 9, title: "The last one", state: "not-started", at: null }),
];

const meta = { title: "Homework/HomeworkFeed", component: HomeworkFeed, args: { feed: { own: true, todo, items } } } satisfies Meta<typeof HomeworkFeed>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Own: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The page says who sees it, under its title.
    await expect(canvas.queryByText(/Nobody but/)).toBeNull();
    const [open, done] = canvas.getAllByRole("list").map((list) => within(list).getAllByRole("listitem"));
    await expect(open).toHaveLength(4);
    await expect(open![0]).toHaveTextContent("Was due Friday, February 5");
    await expect(within(open![0]!).getByText("Past due")).toBeVisible();
    await expect(open![0]).toHaveTextContent("Started, not turned in");
    await expect(open![1]).toHaveTextContent("Due Friday, February 12");
    await expect(within(open![1]!).getByText("Started")).toBeVisible();
    await expect(within(open![2]!).getByText("Not started")).toBeVisible();
    await expect(open![3]).toHaveTextContent("No due date yet");
    const rows = done!;
    await expect(rows).toHaveLength(6);
    await expect(rows[0]).toHaveTextContent("Asked Tuesday, February 9");
    await expect(within(rows[1]!).getByText("Turned in late")).toBeVisible();
    await expect(rows[3]).toHaveTextContent("Picked to share in class: Talk about why");
    // Nothing to open, so it isn't a link.
    await expect(within(rows[4]!).queryByRole("link")).toBeNull();
    await expect(within(rows[4]!).getByText("Not excused")).toBeVisible();
  },
};

export const ForTheirTa: Story = {
  args: { feed: { own: false, todo, items } },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/Nobody but this fellow and the TAs/)).toBeVisible(),
};

export const NothingYet: Story = {
  args: { feed: { own: true, todo: [], items: [] } },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText("No homework yet.")).toBeVisible(),
};

/** A new fellow has nothing turned in, so only the first list is there. */
export const OnlyToDo: Story = {
  args: { feed: { own: true, todo, items: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "To do" })).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Turned in and excuses" })).toBeNull();
  },
};

export const AWholeSemester: Story = {
  args: { feed: { own: true, todo: [], items: Array.from({ length: 20 }, (_, index) => item(`number-${index}`, { title: `Homework ${20 - index}` })) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Homework 20" })).toBeVisible();
    await expect(canvas.getByText("Homework 1")).not.toBeVisible();
    await userEvent.click(canvas.getByText("Earlier homework (12)"));
    await expect(canvas.getByText("Homework 1")).toBeVisible();
  },
};
