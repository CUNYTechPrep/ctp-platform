import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ConfirmView } from "../../app/sign-in/confirm/confirm-view";

const meta = {
  title: "Pages/Finish signing in",
  component: ConfirmView,
  args: { link: { token: "madeUpToken", callbackURL: "/directory", errorCallbackURL: "/sign-in?next=%2Fdirectory" } },
  parameters: { pathname: "/sign-in/confirm" },
} satisfies Meta<typeof ConfirmView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The button sends a form, because a mail system that checks links only opens them. */
export const Default: Story = {
  args: {},
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole<HTMLButtonElement>("button", { name: "Sign in" });
    await expect(button.form).toHaveAttribute("method", "post");
    await expect(Object.fromEntries(new FormData(button.form!))).toEqual({ token: "madeUpToken", callbackURL: "/directory", errorCallbackURL: "/sign-in?next=%2Fdirectory" });
  },
};
