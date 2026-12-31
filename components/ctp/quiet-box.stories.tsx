import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { QuietBox } from "@/components/ctp/quiet-box";

const meta = { title: "CTP/QuietBox", component: QuietBox, args: { label: "What Ben said was next, in Week 4", children: <p>Finish the quiet hours filter.</p> } } satisfies Meta<typeof QuietBox>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("group", { name: "What Ben said was next, in Week 4" })).toBeVisible();
  },
};
