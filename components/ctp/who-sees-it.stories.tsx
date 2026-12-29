import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { WhoSeesIt } from "@/components/ctp/who-sees-it";

const meta = { title: "CTP/WhoSeesIt", component: WhoSeesIt, args: { children: "Only you can open this page." } } satisfies Meta<typeof WhoSeesIt>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Private: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Only you can open this page.")).toBeVisible();
  },
};

export const OthersSeeIt: Story = { args: { open: true, children: "Other people see this page: signed-in members (not guests)." } };

/** Under the title of a page someone works on. */
export const Quiet: Story = { args: { open: true, quiet: true, children: "You and CTP staff can see this." } };
