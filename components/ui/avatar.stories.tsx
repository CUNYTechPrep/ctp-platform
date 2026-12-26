import type { Meta, StoryObj } from "@storybook/react-vite";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

// A 1x1 inline image, so the story does not depend on the network.
const PIXEL = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><rect width='48' height='48' fill='%23336699'/></svg>";

const meta = {
  title: "UI/Avatar",
  component: Avatar,
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithImage: Story = {
  render: () => (
    <Avatar className="size-12">
      <AvatarImage src={PIXEL} alt="Maya Okafor" />
      <AvatarFallback>MO</AvatarFallback>
    </Avatar>
  ),
};

export const FallbackInitials: Story = {
  render: () => (
    <Avatar className="size-12">
      <AvatarImage src="data:image/png;base64,AA==" alt="Carlos Benitez" />
      <AvatarFallback>CB</AvatarFallback>
    </Avatar>
  ),
};
