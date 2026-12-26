import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { BadgeSwitches } from "../../app/me/profile/badge-switches";
import { Toaster } from "../../components/ui/sonner";

const save = createFetchStub(() => jsonResponse({ ok: true }));
const refused = createFetchStub(() => jsonResponse({ error: "not_found", message: "You don't have that badge anymore." }, 404));

const meta = {
  title: "Pages/Badge switches",
  component: BadgeSwitches,
  args: {
    badges: [
      { kind: "LEVEL", label: "FE2", picture: "/badges/fe2.webp", shown: false },
      { kind: "DEVOPS", label: "DevOps", picture: "/badges/devops.webp", shown: true },
    ],
  },
  parameters: { pathname: "/me/profile" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: save.install,
} satisfies Meta<typeof BadgeSwitches>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each switch is for one badge, and saves by itself. */
export const ShowsOneHidesOne: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const level = canvas.getByRole("switch", { name: "Show FE2 on my profile" });
    const devops = canvas.getByRole("switch", { name: "Show DevOps on my profile" });
    await expect(level).not.toBeChecked();
    await expect(devops).toBeChecked();
    await userEvent.click(level);
    await waitFor(() => expect(level).toBeEnabled());
    await userEvent.click(devops);
    const sent = () => (save.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);
    await waitFor(() => expect(sent()).toEqual([{ badge: "FE2", shown: true }, { badge: "DEVOPS", shown: false }]));
    await expect(level).toBeChecked();
    await expect(devops).not.toBeChecked();
  },
};

/** What a new fellow sees. Nobody gave them FE1, and it starts off like the rest. */
export const FirstLevel: Story = {
  args: { badges: [{ kind: "LEVEL", label: "FE1", picture: "/badges/fe1.webp", shown: false }] },
  play: async ({ canvasElement }) => {
    const first = within(canvasElement).getByRole("switch", { name: "Show FE1 on my profile" });
    await expect(first).not.toBeChecked();
    await userEvent.click(first);
    await waitFor(() => expect(first).toBeChecked());
  },
};

/** It goes back to what's saved when the server says no. */
export const NotSaved: Story = {
  beforeEach: refused.install,
  play: async ({ canvasElement }) => {
    const level = within(canvasElement).getByRole("switch", { name: "Show FE2 on my profile" });
    await userEvent.click(level);
    await waitFor(() => expect(within(document.body).getByText("That wasn't saved")).toBeVisible());
    await expect(level).not.toBeChecked();
  },
};
