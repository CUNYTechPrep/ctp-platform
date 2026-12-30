import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import { HelpIcon } from "./help-icon";

const meta = { title: "CTP/HelpIcon", component: HelpIcon, args: { about: "publishing homework" } } satisfies Meta<typeof HelpIcon>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Right after the button it's about. */
export const NextToAnAction: Story = {
  render: (args) => (
    <div className="flex items-center gap-1">
      <Button>Publish now</Button>
      <HelpIcon {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "Help with publishing homework, opens in a new tab" });
    await expect(link).toHaveAttribute("href", "/docs/publishing-homework#when-it-goes-out");
    await expect(link).toHaveAttribute("target", "_blank");
  },
};
