import type { Meta, StoryObj } from "@storybook/react-vite";

import { UserAvatar } from "@/components/ctp/user-avatar";

// A 1x1 inline image, so the story does not depend on the network.
const PIXEL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' fill='%23336699'/></svg>";

const meta = {
  title: "CTP/UserAvatar",
  component: UserAvatar,
  args: { name: "Maya Okafor" },
} satisfies Meta<typeof UserAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Initials: Story = {};

export const WithPicture: Story = {
  args: { image: PIXEL },
};

export const Sizes: Story = {
  render: (args) => (
    <div className="flex items-end gap-4">
      <UserAvatar {...args} size="sm" />
      <UserAvatar {...args} size="md" />
      <UserAvatar {...args} size="lg" />
      <UserAvatar {...args} size="xl" />
    </div>
  ),
};
