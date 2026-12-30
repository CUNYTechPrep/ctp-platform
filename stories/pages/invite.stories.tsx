import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { InviteView } from "../../app/invite/invite-view";

const meta = {
  title: "Pages/Invitation link",
  component: InviteView,
  args: { email: "ada@example.org", token: "abc-123" },
  parameters: { pathname: "/invite" },
} satisfies Meta<typeof InviteView>;

export default meta;
type Story = StoryObj<typeof meta>;

// Opening the page signs nobody in. The button does, with a plain form.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This invitation is for ada@example.org/)).toBeVisible();
    await expect(canvas.getByText(/You need your phone and about 5 minutes/)).toBeVisible();
    const form = canvas.getByRole("button", { name: "Sign in" }).closest("form");
    await expect(form).toHaveFormValues({ token: "abc-123" });
    await expect(form).toHaveAttribute("method", "post");
    await expect(form).toHaveAttribute("action", "/api/invite");
  },
};
