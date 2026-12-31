import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PageCard } from "@/components/ctp/page-card";

const meta = {
  title: "CTP/PageCard",
  component: PageCard,
  args: { id: "this-week", title: "This week", children: <p>Coding is in. Design and your weekly entry are left.</p> },
} satisfies Meta<typeof PageCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("region", { name: "This week" })).toBeVisible();
  },
};

/** What people come to the page for. A page has one at most. */
export const Main: Story = { args: { main: true, end: "2 left" } };

/** A part that fewer people see than the rest of the page. */
export const OnlyForSome: Story = { args: { id: "check-in", title: "Worth a check-in", who: "Only instructors of this track", children: <p>No entry for two weeks.</p> } };
