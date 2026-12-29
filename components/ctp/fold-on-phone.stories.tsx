import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { FoldOnPhone } from "@/components/ctp/fold-on-phone";

const meta = {
  title: "CTP/FoldOnPhone",
  component: FoldOnPhone,
  args: { text: "The problem", children: <p>Find the longest name on the list. With a tie, it&apos;s the first one.</p> },
} satisfies Meta<typeof FoldOnPhone>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Make the window narrow, and it's one line that opens. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/longest name/)).toBeVisible();
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

export const OnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/longest name/)).not.toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "The problem", expanded: false }));
    await expect(canvas.getByText(/longest name/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "The problem", expanded: true })).toBeVisible();
  },
};
