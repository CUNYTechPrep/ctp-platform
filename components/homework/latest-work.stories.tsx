import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { LatestWork } from "@/components/homework/latest-work";
import { leftWork } from "@/lib/homework/last-saved";

const [FIRST, LATER] = ["2027-02-01T12:00:00.000Z", "2027-02-01T12:30:00.000Z"];
const reload = fn();

const meta = {
  title: "Homework/LatestWork",
  component: LatestWork,
  args: { userId: "me", itemId: "never-left", updatedAt: FIRST, reload, children: <p>Their work.</p> },
  beforeEach: () => {
    reload.mockReset();
  },
} satisfies Meta<typeof LatestWork>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstTime: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Their work.")).toBeVisible();
  },
};

/** The Back button brought back an old page, so it asks for a new one and never shows the old work. */
export const CameBack: Story = {
  args: { itemId: "came-back", beside: <p>The problem.</p> },
  beforeEach: () => leftWork("me", "came-back", () => LATER, Promise.resolve()),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Getting your latest work…");
    await expect(canvas.queryByText("Their work.")).toBeNull();
    await expect(canvas.getByText("The problem.")).toBeVisible();
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

/** They left and came back without a newer save, so there's nothing to wait for. */
export const NothingNewer: Story = {
  args: { itemId: "nothing-newer" },
  beforeEach: () => leftWork("me", "nothing-newer", () => FIRST, Promise.resolve()),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText("Their work.")).toBeVisible();
  },
};

/** The new page never comes. Their work is saved, so it says so. */
export const TooSlow: Story = {
  args: { itemId: "too-slow" },
  beforeEach: () => leftWork("me", "too-slow", () => LATER, Promise.resolve()),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Reload the page" }, { timeout: 9_000 }));
    await expect(reload).toHaveBeenCalled();
  },
};

/** The last save is still on its way. A reload would end it, so there's no button for that. */
export const StillSaving: Story = {
  args: { itemId: "still-saving" },
  beforeEach: () => leftWork("me", "still-saving", () => FIRST, new Promise(() => {})),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(/still being saved. Keep this page open/, {}, { timeout: 9_000 });
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
