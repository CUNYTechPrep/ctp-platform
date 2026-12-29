import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SampleNotice } from "./sample-notice";

const meta = { title: "CTP/SampleNotice", component: SampleNotice, tags: ["!design-system"], args: { name: "Carlos Benitez" } } satisfies Meta<typeof SampleNotice>;
export default meta;
type Story = StoryObj<typeof meta>;

/** On every page while someone on staging is a made-up person. */
export const AsAnAdmin: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "Made-up person" })).toHaveTextContent("You're Carlos Benitez, a made-up person.");
    await expect(canvas.getByRole("link", { name: "Be someone else" })).toHaveAttribute("href", "/staging/people");
    await expect(canvas.getByRole("button", { name: "Be yourself again" }).closest("form")).toHaveAttribute("action", "/api/staging/sign-in");
  },
};
/** Another fellow, as an Admin, closed that account. The way back is still there. */
export const SignedOut: Story = {
  args: { name: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Be yourself again" })).toBeVisible();
  },
};
