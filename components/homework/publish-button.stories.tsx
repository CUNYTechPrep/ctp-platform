import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { PublishButton } from "@/components/homework/publish-button";

const request = fn<typeof fetch>();

const meta = {
  title: "Homework/PublishButton",
  component: PublishButton,
  args: { versionId: "sample-2", title: "The longest name on the list" },
  beforeEach: () => {
    const real = globalThis.fetch;
    request.mockReset();
    globalThis.fetch = request;
    return () => {
      globalThis.fetch = real;
    };
  },
} satisfies Meta<typeof PublishButton>;

export default meta;
type Story = StoryObj<typeof meta>;

const press = async (canvasElement: HTMLElement) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Publish" }));
  const dialog = within(await within(document.body).findByRole("dialog"));
  await expect(request).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole("button", { name: "Publish" }));
  return dialog;
};

/** It asks first, because it can't be taken back. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    request.mockResolvedValue(Response.json({ published: true, already: false }));
    await press(canvasElement);
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(request).toHaveBeenCalledWith("/api/admin/homework/versions/sample-2/publish", { method: "POST" });
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** Without an answer it doesn't claim that nothing happened. */
export const NoAnswer: Story = {
  play: async ({ canvasElement }) => {
    request.mockRejectedValue(new TypeError("offline"));
    const dialog = await press(canvasElement);
    await expect(await dialog.findByRole("alert")).toHaveTextContent("may or may not be out");
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};
