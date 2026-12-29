import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { ConfirmView } from "../../app/sign-in/confirm/confirm-view";
import { LinkOverView } from "../../app/sign-in/confirm/link-over-view";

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
    const button = within(canvasElement).getByRole<HTMLButtonElement>("button", { name: "Finish signing in" });
    await expect(button.form).toHaveAttribute("method", "post");
    await expect(Object.fromEntries(new FormData(button.form!))).toEqual({ token: "madeUpToken", callbackURL: "/directory", errorCallbackURL: "/sign-in?next=%2Fdirectory" });
  },
};

/** The first press uses the link up, so a double click sends one form and not two. */
export const DoubleClick: Story = {
  args: {},
  play: async ({ canvasElement }) => {
    const sent: boolean[] = [];
    // Counts what the page would send, and keeps the story from leaving.
    const count = (event: Event) => {
      sent.push(!event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener("submit", count);
    try {
      await userEvent.dblClick(within(canvasElement).getByRole("button", { name: "Finish signing in" }));
      await expect(sent).toEqual([true, false]);
    } finally {
      window.removeEventListener("submit", count);
    }
  },
};

/** The link was used or is too old. There's nothing to press but a way to a new one. */
export const LinkIsOver: Story = {
  render: () => <LinkOverView signIn="/sign-in?next=%2Fdirectory" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "This link doesn't work anymore" })).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.getByRole("link", { name: "Get a new link" })).toHaveAttribute("href", "/sign-in?next=%2Fdirectory");
  },
};
