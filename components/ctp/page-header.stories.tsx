import type { Meta, StoryObj } from "@storybook/react-vite";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

const meta = {
  title: "CTP/PageHeader",
  component: PageHeader,
  args: { title: "Directory", description: "Fellows, mentors, alumni, staff and partners who share their profile." },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TitleOnly: Story = { args: { description: undefined } };

export const WithActions: Story = {
  args: {
    title: "Edit your profile",
    actions: (
      <Button asChild variant="outline">
        <a href="/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11">View public profile</a>
      </Button>
    ),
  },
};
