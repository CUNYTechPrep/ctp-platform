import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const meta = {
  title: "UI/Switch",
  component: Switch,
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Switch id="visible" />
      <Label htmlFor="visible">Show my profile in the directory</Label>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("switch", { name: "Show my profile in the directory" });
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await expect(toggle).toBeChecked();
  },
};

export const OnAndDisabled: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Switch id="on" defaultChecked />
        <Label htmlFor="on">Email notifications</Label>
      </div>
      <div className="flex items-center gap-3">
        <Switch id="locked-switch" disabled defaultChecked />
        <Label htmlFor="locked-switch">Managed by staff</Label>
      </div>
    </div>
  ),
};
