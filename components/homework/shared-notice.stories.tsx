import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SharedNotice } from "@/components/homework/shared-notice";

const meta = {
  title: "Homework/SharedNotice",
  component: SharedNotice,
  args: { shared: { note: "Walk us through your loop.", review: { week: 3, at: new Date("2027-02-19T20:00:00Z") } } },
} satisfies Meta<typeof SharedNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithANote: Story = {
  play: async ({ canvasElement }) => {
    const notice = within(canvasElement).getByRole("note");
    await expect(notice).toHaveTextContent("the homework review in Week 3, Friday, February 19 at 3:00 PM.");
    await expect(notice).toHaveTextContent("Note for you: Walk us through your loop.");
  },
};

export const WithoutANote: Story = {
  args: { shared: { note: "", review: null } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("note")).not.toHaveTextContent("Note for you");
  },
};
