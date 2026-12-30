import type { Meta, StoryObj } from "@storybook/react-vite";
import { page } from "vitest/browser";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { UserMenu } from "@/components/ctp/user-menu";
import { leaveWithoutAsking } from "@/lib/homework/ask-before-leaving";

import { authClient } from "../../.storybook/mocks/auth-client";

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
    const item = await screen.findByRole("menuitem", { name: "Your profile" });
    await waitFor(() => expect(item).toBeVisible());
    await expect(screen.getByRole("menuitem", { name: "Edit your profile" })).toBeVisible();
    // The dashboard is the first of the menu on the left.
    await expect(screen.queryByRole("menuitem", { name: "Your dashboard" })).toBeNull();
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
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
    // What staff do is all in the menu on the left.
    await expect(screen.queryByRole("menuitem", { name: "Admin" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

/** Signing out deletes what Brainstorm keeps in this browser, so it asks first. */
export const SigningOutWithAChat: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    localStorage.setItem("ctp-brainstorm:maya:owls", "{}");
    return () => localStorage.removeItem("ctp-brainstorm:maya:owls");
  },
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: /^Account menu/ }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
      await expect(ask).toHaveBeenCalledExactlyOnceWith("Signing out deletes your Brainstorm chat and drafts in this browser. Sign out anyway?");
      await expect(authClient.signOut).not.toHaveBeenCalled();
      await expect(localStorage.getItem("ctp-brainstorm:maya:owls")).toBe("{}");
    } finally {
      ask.mockRestore();
    }
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

/** The same for a note about a team that isn't saved. */
export const SigningOutWithATeamNote: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    localStorage.setItem("ctp-team-note:maya:owls:3", "{}");
    return () => localStorage.removeItem("ctp-team-note:maya:owls:3");
  },
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: /^Account menu/ }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
      await expect(ask).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^You have a note about a team that isn't saved/));
      await expect(authClient.signOut).not.toHaveBeenCalled();
      await expect(localStorage.getItem("ctp-team-note:maya:owls:3")).toBe("{}");
    } finally {
      ask.mockRestore();
    }
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

let unsaved = false;
function Unsaved() {
  useAskBeforeLeaving(() => unsaved);
  return <p>Something here isn&apos;t saved.</p>;
}

/** With something unsaved on the page, it asks while they're still signed in. After a yes, the browser doesn't ask again. */
export const SigningOutUnsaved: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    unsaved = true;
    // Or the browser would ask when the story goes.
    return () => {
      unsaved = false;
      leaveWithoutAsking(false);
    };
  },
  render: (args) => (
    <>
      <UserMenu {...args} />
      <Unsaved />
    </>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: /^Account menu/ }));
      await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
      await expect(ask).toHaveBeenCalledTimes(1);
      await expect(authClient.signOut).not.toHaveBeenCalled();
      ask.mockReturnValue(true);
      // It fails here, because one that works opens another page.
      authClient.signOut.mockResolvedValueOnce({ error: { message: "No" } });
      await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
      await waitFor(() => expect(authClient.signOut).toHaveBeenCalledTimes(1));
      // It's there without words for a moment.
      await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
      // While it's on its way the menu can't be closed, so nothing on the page changes after they said yes.
      let answer: (said: { error: { message: string } }) => void = () => {};
      authClient.signOut.mockImplementationOnce(() => new Promise((done) => (answer = done)));
      await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
      await expect(await screen.findByRole("menuitem", { name: "Signing out…" })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect(screen.getByRole("menuitem", { name: "Signing out…" })).toBeVisible();
      answer({ error: { message: "No" } });
      await expect(await screen.findByRole("menuitem", { name: "Sign out" })).toBeVisible();
    } finally {
      ask.mockRestore();
    }
    const closing = () => !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    await expect(closing()).toBe(true);
    leaveWithoutAsking();
    await expect(closing()).toBe(false);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};
