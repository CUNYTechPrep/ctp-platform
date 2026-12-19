import type { Meta, StoryObj } from "@storybook/react-vite";
import { Users } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { Button } from "@/components/ui/button";

const meta = {
  title: "CTP/EmptyState",
  component: EmptyState,
  args: {
    title: "No profiles to show yet",
    body: "Profiles appear here once their owners have signed in and chosen what to share.",
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithIconAndAction: Story = {
  args: {
    icon: <Users aria-hidden="true" />,
    title: "No one matches these filters",
    body: "Try a shorter name or clear the filters.",
    action: (
      <Button asChild variant="outline">
        <a href="/directory">Show everyone</a>
      </Button>
    ),
  },
};
