import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PageTabs } from "@/components/ctp/page-tabs";

const pages = [{ url: "/me/teams/work", title: "Who's doing what" }, { url: "/me/teams/timeline", title: "Timeline" }, { url: "/teaching/team-notes", title: "Team notes" }, { url: "/teaching/projects", title: "Pitches" }, { url: "/teaching/teams", title: "Placing" }];

const meta = { title: "CTP/PageTabs", component: PageTabs, args: { label: "Teams", pages, current: "/me/teams/timeline" }, parameters: { layout: "padded" } } satisfies Meta<typeof PageTabs>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Teams: Story = {
  play: async ({ canvasElement }) => {
    const tabs = within(within(canvasElement).getByRole("navigation", { name: "Teams" }));
    await expect(tabs.getAllByRole("link")).toHaveLength(5);
    await expect(tabs.getByRole("link", { name: "Timeline" })).toHaveAttribute("aria-current", "page");
  },
};

/** With one page there's nothing to pick. */
export const OnlyOne: Story = {
  args: { pages: pages.slice(0, 1) },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
  },
};
