import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";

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
