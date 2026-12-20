import type { Meta, StoryObj } from "@storybook/react-vite";

import { SiteFooter } from "@/components/ctp/site-footer";

const meta = {
  title: "CTP/SiteFooter",
  component: SiteFooter,
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
