import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { FlaggedList } from "@/components/homework/flagged-list";

const meta = {
  title: "Homework/FlaggedList",
  component: FlaggedList,
  args: {
    back: "?flagged=all",
    answers: [
      { submissionId: "a", fellow: "Maya Okafor", left: false, week: 1, title: "Which plants are thirsty?", kind: "CODE", note: "Walk us through your loop." },
      { submissionId: "b", fellow: "Theo Brandt", left: true, week: 2, title: "Counting coats", kind: "CODE", note: "" },
    ],
  },
} satisfies Meta<typeof FlaggedList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Maya Okafor, Which plants are thirsty?" })).toHaveAttribute("href", "/homework/review/a?flagged=all");
    await expect(canvas.getByText("Walk us through your loop.")).toBeVisible();
    await expect(canvas.getAllByText("Not in this section anymore")).toHaveLength(1);
  },
};
