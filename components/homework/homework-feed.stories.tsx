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

const meta = { title: "Homework/HomeworkFeed", component: HomeworkFeed, args: { feed: { own: true, items } } } satisfies Meta<typeof HomeworkFeed>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Own: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Nobody but you, your TA and your instructors/)).toBeVisible();
    const rows = canvas.getAllByRole("listitem");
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
  args: { feed: { own: false, items } },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/Nobody but this fellow, their TA/)).toBeVisible(),
};

export const NothingYet: Story = { args: { feed: { own: true, items: [] } } };

export const AWholeSemester: Story = {
  args: { feed: { own: true, items: Array.from({ length: 20 }, (_, index) => item(`number-${index}`, { title: `Homework ${20 - index}` })) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Homework 20" })).toBeVisible();
    await expect(canvas.getByText("Homework 1")).not.toBeVisible();
    await userEvent.click(canvas.getByText("Earlier homework (12)"));
    await expect(canvas.getByText("Homework 1")).toBeVisible();
  },
};
