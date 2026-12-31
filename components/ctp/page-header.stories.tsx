import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";

const meta = {
  title: "CTP/PageHeader",
  component: PageHeader,
  args: { title: "Directory", description: "Fellows, mentors, alumni, staff and partners who share their profile." },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const longAddress = `${"a-long-name-".repeat(5)}@example.org`;
/** A long address breaks, so the page isn't wider than a small phone. */
export const LongWord: Story = {
  args: { title: longAddress, description: `You're signing in as ${longAddress}.` },
  decorators: [(Story) => <div className="w-64"><Story /></div>],
  play: async ({ canvasElement }) => {
    const header = within(canvasElement).getByRole("heading").closest("header")!;
    await expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth);
  },
};

export const TitleOnly: Story = { args: { description: undefined } };

/** A page that belongs under another one. */
export const WithAWayBack: Story = {
  args: { back: { href: "/admin", text: "Admin" }, title: "Cohorts", description: "When each cohort runs, and who is in it." },
};

/** A word next to the title. */
export const WithFacts: Story = {
  args: { title: "Your advancement", facts: "Friday section, Week 5 of 13", description: undefined, actions: <Button size="sm">Write this week&apos;s entry</Button> },
};

export const WithActions: Story = {
  args: {
    title: "Edit your profile",
    actions: (
      <Button asChild variant="outline">
        <a href="/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11">View your profile</a>
      </Button>
    ),
  },
};
