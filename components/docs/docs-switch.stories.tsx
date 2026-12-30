import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DocsSwitch } from "@/components/docs/docs-switch";

const meta = { title: "CTP/DocsSwitch", component: DocsSwitch, args: { sets: ["platform", "development", "class"], current: "class" } } satisfies Meta<typeof DocsSwitch>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/docs", "/dev-help", "/class-docs"]);
    await expect(canvas.getByRole("link", { name: "Class docs" })).toHaveAttribute("aria-current", "page");
  },
};

/** A deployed platform doesn't have the development docs. */
export const Deployed: Story = { args: { sets: ["platform", "class"], current: "platform" } };

/** Someone who only has the help pages doesn't get it. */
export const OnlyOne: Story = {
  tags: ["!design-system"],
  args: { sets: ["platform"], current: "platform" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  },
};
