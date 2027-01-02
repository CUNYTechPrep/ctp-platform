import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DocsSwitch } from "@/components/docs/docs-switch";

const meta = { title: "CTP/DocsSwitch", component: DocsSwitch, args: { sets: ["help", "docs", "class"], current: "class" } } satisfies Meta<typeof DocsSwitch>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/docs", "/dev-help", "/class-docs/homework-guide"]);
    await expect(canvas.getByRole("link", { name: "Class docs" })).toHaveAttribute("aria-current", "page");
  },
};

/** Someone without a class, like a partner, has two. */
export const WithoutAClass: Story = {
  args: { sets: ["help", "docs"], current: "docs" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("link").map(({ textContent }) => textContent)).toEqual(["Help", "Docs"]);
  },
};
