import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { WeekItems } from "@/components/homework/week-list";

const meta = {
  title: "Homework/WeekItems",
  component: WeekItems,
  args: {
    week: {
      week: 1,
      due: new Date("2027-02-05T20:00:00Z"),
      current: true,
      items: [
        { slug: "longest-name", title: "The longest name on the list", kind: "CODE", progress: "turned-in", shared: true },
        { slug: "thirsty-plants", title: "Which plants are thirsty?", kind: "CODE", progress: "turned-in-late", shared: false },
        { slug: "library-hold", title: "Holding a library book", kind: "WRITING", progress: "started", shared: false },
        { slug: "watch-the-talk", title: "Watch the talk", kind: "TICK", progress: "not-started", shared: false },
      ],
    },
  },
} satisfies Meta<typeof WeekItems>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Which plants are thirsty?" })).toHaveAttribute("href", "/homework/week/1/thirsty-plants");
    await expect(canvas.getByText("Turned in late")).toBeVisible();
    const picked = canvas.getAllByRole("listitem").filter((item) => within(item).queryByText("Picked to share in class"));
    await expect(picked).toHaveLength(1);
    await expect(picked[0]).toHaveTextContent("The longest name on the list");
  },
};

/** What a TA or an instructor sees: the same list, without anyone's progress. */
export const Looking: Story = { args: { showProgress: false } };
