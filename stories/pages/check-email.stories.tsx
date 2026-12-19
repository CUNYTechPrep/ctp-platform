import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import CheckEmailPage from "../../app/sign-in/check-email/page";

// The page has no data, so the page component itself is the story.
const meta = {
  title: "Pages/Check email",
  component: CheckEmailPage,
  parameters: { pathname: "/sign-in/check-email" },
} satisfies Meta<typeof CheckEmailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Your sign-in link is on its way" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/sign-in");
  },
};
