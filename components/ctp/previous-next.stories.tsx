import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PreviousNext } from "@/components/ctp/previous-next";

const meta = {
  title: "CTP/PreviousNext",
  component: PreviousNext,
  args: { label: "Other fellows", previous: { href: "/homework/review/a", name: "Ana Reyes" }, next: { href: "/homework/review/c", name: "Theo Brandt" } },
} satisfies Meta<typeof PreviousNext>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Both: Story = {
  play: async ({ canvasElement }) => {
    const links = within(within(canvasElement).getByRole("navigation", { name: "Other fellows" })).getAllByRole("link");
    await expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Previous: Ana Reyes", "/homework/review/a"], ["Next: Theo Brandt", "/homework/review/c"]]);
  },
};

/** The first one of the list. Next stays on the right. */
export const First: Story = { args: { previous: null } };

/** There's nobody else, so there's nothing to show. */
export const Alone: Story = {
  args: { previous: null, next: null },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
  },
};
