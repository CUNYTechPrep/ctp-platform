import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast, Toaster } from "@/components/ui/sonner";

import { setPathname } from "../../.storybook/mocks/next-navigation";

const meta = {
  title: "UI/Toaster",
  component: Toaster,
  render: () => (
    <>
      <Button variant="outline" onClick={() => toast.success("Profile saved", { toasterId: "story", description: "Everyone who can see your profile sees it now." })}>
        Save
      </Button>
      {/* Its own place for toasts: the design system page has one already. */}
      <Toaster id="story" />
    </>
  ),
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ShowsToast: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    const toast = await screen.findByText("Profile saved");
    await waitFor(() => expect(toast).toBeVisible());
  },
};

/** An error stays until someone closes it, also over an open window, and the window stays open. */
export const AnErrorStays: Story = {
  render: () => (
    <>
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline">Open</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Change the name</DialogTitle>
          <DialogDescription>Everyone sees it.</DialogDescription>
          <Button onClick={() => toast.error("Nothing was saved", { toasterId: "story", description: "Try again in a moment." })}>Save</Button>
        </DialogContent>
      </Dialog>
      <Toaster id="story" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Open" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));
    const said = await screen.findByText("Nothing was saved");
    await waitFor(() => expect(said).toBeVisible());
    await userEvent.click(within(said.closest("li")!).getByRole("button", { name: "Close toast" }));
    await waitFor(() => expect(screen.queryByText("Nothing was saved")).toBeNull());
    await expect(screen.getByRole("dialog")).toBeVisible();
  },
};

/** The same error twice is a new one the second time, so a second press doesn't look like nothing happened. */
export const TheSameErrorTwice: Story = {
  tags: ["!design-system"],
  render: () => (
    <>
      <Button onClick={() => toast.error("Nothing was saved", { toasterId: "story", description: "The name is taken." })}>Save</Button>
      <Button onClick={() => toast.error("Nothing was saved", { toasterId: "story" })}>Save again</Button>
      <Toaster id="story" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    const first = (await screen.findByText("Nothing was saved")).closest("li")!;
    await userEvent.click(canvas.getByRole("button", { name: "Save again" }));
    await waitFor(() => expect(first.isConnected).toBe(false));
    const second = screen.getByText("Nothing was saved");
    await waitFor(() => expect(second).toBeVisible());
    // Nothing of the first one is left on it.
    await expect(screen.queryByText("The name is taken.")).toBeNull();
  },
};

function TwoPages() {
  const [page, setPage] = useState("/");
  setPathname(page);
  return (
    <>
      <Button onClick={() => toast.error("The profile was not saved", { toasterId: "story" })}>Save</Button>
      <Button onClick={() => setPage("/directory")}>Directory</Button>
      <Toaster id="story" />
    </>
  );
}

/** An error goes away with the page it's about. */
export const AnErrorEndsWithItsPage: Story = {
  tags: ["!design-system"],
  render: () => <TwoPages />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("The profile was not saved")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Directory" }));
    await waitFor(() => expect(screen.queryByText("The profile was not saved")).toBeNull());
  },
};
