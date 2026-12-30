import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { CheckEmailView } from "../../app/sign-in/check-email/check-email-view";

// The page reads ?next= and passes it to the view. The view has no data, so the
// story gives it the next path the page would pass.
const meta = {
  title: "Pages/Check email",
  component: CheckEmailView,
  args: { next: "/" },
  parameters: { pathname: "/sign-in/check-email" },
} satisfies Meta<typeof CheckEmailView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "If you were invited, your link is on its way" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Send it again, or change the address" })).toHaveAttribute("href", "/sign-in?next=%2F");
  },
};

/** Nobody can tell from this page whether the address was invited. */
export const WithTheAddress: Story = {
  args: { email: "pat@example.org" },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByRole("heading", { name: "If pat@example.org was invited, your link is on its way" })).toBeVisible(),
};

// With a next path, the back link keeps it, so the person returns to the page they asked for.
export const KeepsNextPath: Story = {
  args: { next: "/directory" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Send it again, or change the address" })).toHaveAttribute("href", "/sign-in?next=%2Fdirectory");
  },
};
