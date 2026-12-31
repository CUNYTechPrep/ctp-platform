import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { More } from "@/components/ctp/more";

const meta = {
  title: "CTP/More",
  component: More,
  args: { text: "Show the 3 weeks before", children: <p>Weeks 1 to 3, with what was turned in.</p> },
} satisfies Meta<typeof More>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One line that says what's inside, and opens with a click or the keyboard. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/turned in/)).not.toBeVisible();
    await userEvent.click(canvas.getByText("Show the 3 weeks before"));
    await expect(canvas.getByText(/turned in/)).toBeVisible();
  },
};

/** Something in it needs them now. */
export const OpenFromTheStart: Story = {
  args: { text: "2 classes aren't excused", open: true, children: <p>Week 2 and Week 3. You can still ask.</p> },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/still ask/)).toBeVisible();
  },
};

/** As wide as what's around it, for a list that belongs to it. */
export const AsARow: Story = {
  args: { text: "Backlog, 6 cards", row: true, children: <p>Report a place, Offline map and 4 more.</p> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Backlog, 6 cards"));
    await expect(canvas.getByText(/Offline map/)).toBeVisible();
  },
};

/** The same line twice. A screen reader also hears whose it is. */
export const MoreThanOnce: Story = {
  render: () => (
    <div className="grid gap-3">
      <More text="Standup notes" of="Night Owls"><p>Notes of the Night Owls.</p></More>
      <More text="Standup notes" of="Day Larks"><p>Notes of the Day Larks.</p></More>
    </div>
  ),
};
