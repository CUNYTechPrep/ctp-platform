import type { Meta, StoryObj } from "@storybook/react-vite";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const meta = {
  title: "UI/Textarea",
  component: Textarea,
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="grid max-w-lg gap-2">
      <Label htmlFor="bio">Bio</Label>
      <Textarea id="bio" rows={4} placeholder="What you are working on." {...args} />
    </div>
  ),
};
