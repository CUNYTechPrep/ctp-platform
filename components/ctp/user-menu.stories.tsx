import type { Meta, StoryObj } from "@storybook/react-vite";
import { page } from "vitest/browser";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { UserMenu } from "@/components/ctp/user-menu";

const meta = {
  title: "CTP/UserMenu",
  component: UserMenu,
  args: {
    name: "Maya Okafor",
    email: "maya.okafor@example.com",
    image: null,
    roles: ["FELLOW"],
    publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
  },
} satisfies Meta<typeof UserMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fellow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    // The name holds the visible initials and the full name, each once, at desktop width.
    await expect(canvas.getByRole("button", { name: "Account menu for MO Maya Okafor" })).toBeVisible();
    // Below sm the visible name is hidden and a visually hidden copy keeps the same name.
    const { innerWidth, innerHeight } = window;
    await page.viewport(375, 812);
    try {
      await waitFor(() => expect(window.innerWidth).toBeLessThan(640));
      await waitFor(() => expect(canvas.getByRole("button", { name: "Account menu for MO Maya Okafor" })).toBeVisible());
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
    await userEvent.click(canvas.getByRole("button", { name: "Account menu for MO Maya Okafor" }));
    const item = await screen.findByRole("menuitem", { name: "Your account" });
    await waitFor(() => expect(item).toBeVisible());
    await expect(screen.getByRole("menuitem", { name: "Edit your profile" })).toBeVisible();
    await expect(screen.getByRole("menuitem", { name: "Your public profile" })).toBeVisible();
    await expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    // Only staff see the admin link.
    await expect(screen.queryByRole("menuitem", { name: "Admin" })).toBeNull();
    // Close the menu, so the page is no longer hidden behind it when the accessibility check runs.
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

export const Staff: Story = {
  args: { name: "Carlos Benitez", email: "carlos.benitez@example.com", roles: ["STAFF"], publicId: "2f9a5e6c-7b48-4d1e-a0c3-9d2b7f6e1044" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Account menu for CB Carlos Benitez" }));
    const admin = await screen.findByRole("menuitem", { name: "Admin" });
    await waitFor(() => expect(admin).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};
