import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { NameNotice } from "@/components/ctp/name-notice";

const meta = { title: "CTP/NameNotice", component: NameNotice, parameters: { pathname: "/directory" } } satisfies Meta<typeof NameNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Add your name" })).toHaveAttribute("href", "/me/profile");
  },
};

/** The page where they add it already asks. */
export const OnTheProfilePage: Story = {
  parameters: { pathname: "/me/profile" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  },
};
