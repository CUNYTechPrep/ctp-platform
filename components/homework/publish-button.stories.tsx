import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { PublishButton } from "@/components/homework/publish-button";

const request = fn<typeof fetch>();

const meta = {
  title: "Homework/PublishButton",
  component: PublishButton,
  args: { versionId: "sample-2", title: "The longest name on the list", sections: [{ id: "fri", name: "Friday 3:00 PM" }, { id: "tue", name: "Tuesday 6:30 PM" }] },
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
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Publish now" }));
  const dialog = within(await within(document.body).findByRole("dialog"));
  await expect(request).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole("button", { name: "Publish now" }));
  return dialog;
};

/** It asks first, because it can't be taken back. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    request.mockResolvedValue(Response.json({ published: true, already: false }));
    await press(canvasElement);
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(request).toHaveBeenCalledWith("/api/admin/homework/versions/sample-2/publish", expect.objectContaining({ method: "POST", body: JSON.stringify({ sectionIds: ["fri", "tue"] }) }));
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** One section can get it before the other. */
export const OneSection: Story = {
  play: async ({ canvasElement }) => {
    request.mockResolvedValue(Response.json({ published: true, already: false }));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Publish now" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Friday 3:00 PM" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tuesday 6:30 PM" }));
    await expect(dialog.getByRole("button", { name: "Publish now" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tuesday 6:30 PM" }));
    await userEvent.click(dialog.getByRole("button", { name: "Publish now" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("/api/admin/homework/versions/sample-2/publish", expect.objectContaining({ body: JSON.stringify({ sectionIds: ["tue"] }) })));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** Friday first and then Tuesday, with the page still open. */
export const OneAfterTheOther: Story = {
  tags: ["!design-system"],
  beforeEach: () => () => void routerMock.refresh.mockReset(),
  render: function Page(args) {
    const [sections, setSections] = useState(args.sections);
    routerMock.refresh.mockImplementation(() => setSections(args.sections.slice(1)));
    return <PublishButton {...args} sections={sections} />;
  },
  play: async ({ canvasElement }) => {
    request.mockImplementation(async () => Response.json({ published: true, already: false }));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Publish now" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Tuesday 6:30 PM" }));
    await userEvent.click(dialog.getByRole("button", { name: "Publish now" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    request.mockClear();
    await press(canvasElement);
    await waitFor(() => expect(request).toHaveBeenCalledWith("/api/admin/homework/versions/sample-2/publish", expect.objectContaining({ body: JSON.stringify({ sectionIds: ["tue"] }) })));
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
