import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SharedNotice } from "@/components/homework/shared-notice";

const meta = {
  title: "Homework/SharedNotice",
  component: SharedNotice,
  args: { shared: { note: "Walk us through your loop." } },
} satisfies Meta<typeof SharedNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithANote: Story = {
  play: async ({ canvasElement }) => {
    const notice = within(canvasElement).getByRole("note");
    await expect(notice).toHaveTextContent("Your TA or instructor will say when.");
    await expect(notice).toHaveTextContent("Note for you: Walk us through your loop.");
  },
};

export const WithoutANote: Story = {
  args: { shared: { note: "" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("note")).not.toHaveTextContent("Note for you");
  },
};
