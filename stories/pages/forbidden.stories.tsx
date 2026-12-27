import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import Forbidden from "../../app/forbidden";

// Shown with a 403 when a signed-in user's role is not allowed (see requireRole).
const meta = {
  title: "Pages/Forbidden (403)",
  component: Forbidden,
  parameters: { pathname: "/admin" },
} satisfies Meta<typeof Forbidden>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "You do not have access" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Go to your dashboard" })).toHaveAttribute("href", "/me");
  },
};
