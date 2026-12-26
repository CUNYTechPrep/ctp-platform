import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, within } from "storybook/test";

import { SiteFooter } from "@/components/ctp/site-footer";

const meta = {
  title: "CTP/SiteFooter",
  component: SiteFooter,
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  },
};

/** For someone in the program who runs the platform themselves. */
export const OnYourOwnComputer: Story = {
  args: { showDesign: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Design system" })).toHaveAttribute("href", "/docs/design-system");
  },
};
