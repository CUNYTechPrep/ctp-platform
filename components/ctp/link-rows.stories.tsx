import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { LinkRow, LinkRows, NeedsSomeone, WaitsLink } from "@/components/ctp/link-rows";

const meta = {
  title: "CTP/LinkRows",
  component: LinkRows,
  args: {
    label: "Waiting for you",
    children: (
      <>
        <LinkRow href="/teaching/attendance/4" title="Week 4's class isn't confirmed" detail="It counts for nobody until you confirm it" end="Confirm" is="now" />
        <LinkRow href="/teaching/attendance/3" title="1 asked to be excused from Week 3's class" end="Answer" />
        <LinkRow href="/homework/share" title="2 flagged to share" detail="Friday section" end="See them" />
      </>
    ),
  },
} satisfies Meta<typeof LinkRows>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const rows = within(within(canvasElement).getByRole("list", { name: "Waiting for you" })).getAllByRole("listitem");
    await expect(rows).toHaveLength(3);
    await expect(within(rows[0]!).getByRole("link", { name: "Week 4's class isn't confirmed" })).toHaveAttribute("href", "/teaching/attendance/4");
  },
};

/** What's left, with how each one stands. */
export const HowEachStands: Story = {
  args: {
    label: "This week",
    children: (
      <>
        <LinkRow href="/homework/week/5/closest-room" title="Closest open room" detail="Coding" end="Turned in" is="done" />
        <LinkRow href="/homework/week/5/report-a-place" title="Report a wrong place" detail="Design" end="Started" />
      </>
    ),
  },
};

/** Beside what's open, like a list of pitches and the one they read. */
export const OneIsOpen: Story = {
  args: {
    label: "Pitches",
    className: "max-w-sm",
    children: (
      <>
        <LinkRow href="#study-spots" title="Study Spots" detail="Your own pitch" />
        <LinkRow href="#meal-swap" title="Meal Swap" detail="Ana's pitch" current />
        <LinkRow href="#bike-buddy" title="Bike Buddy" detail="Leo's pitch" />
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { current: "page" })).toHaveTextContent("Meal Swap");
  },
};

/** What can't wait, on top of a page. */
export const CantWait: Story = {
  render: () => (
    <NeedsSomeone
      id="needs-someone"
      title="2 things need someone"
      items={[
        { what: "Quiet hours filter is late", why: "It was due Mar 12. Ben has it.", href: "#quiet-hours", fix: "Finish it or move it" },
        { what: "Live noise level waits for Day Larks", why: "Their part is due the same day, Mar 19.", href: "#live-noise", fix: "See three ways out" },
      ]}
    />
  ),
};

/** Only one thing waits, and it can go in a line. */
export const OneThingWaits: Story = { render: () => <WaitsLink href="#pull-request">One pull request waits for a review</WaitsLink> };
