import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { toast, Toaster } from "@/components/ui/sonner";

import { setPathname } from "../../.storybook/mocks/next-navigation";

const meta = { title: "Pages/Errors on a page" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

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
