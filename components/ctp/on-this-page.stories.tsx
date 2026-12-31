import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { OnThisPage } from "@/components/ctp/on-this-page";

const meta = { title: "CTP/OnThisPage", component: OnThisPage, args: { parts: [["level", "Level"], ["homework", "Homework"]] } } satisfies Meta<typeof OnThisPage>;

export default meta;

export const Default: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole("navigation", { name: "On this page" });
    await expect(within(nav).getByRole("link", { name: "Homework" })).toHaveAttribute("href", "#homework");
  },
};
