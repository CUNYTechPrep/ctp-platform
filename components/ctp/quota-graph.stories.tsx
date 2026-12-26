import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { QuotaGraph } from "@/components/ctp/quota-graph";
import { quotaOf } from "@/lib/homework/quota";

const day = (date: number) => new Date(Date.UTC(2027, 2, date));
const month = { start: day(1), end: day(32), limit: 10 };

const meta = {
  title: "CTP/QuotaGraph",
  component: QuotaGraph,
  args: {
    name: "Claude Code",
    quota: quotaOf({ ...month, used: 3, now: day(16) }),
    amount: (value: number) => `$${value.toFixed(2)}`,
    moment: (date: Date) => date.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }),
    again: "on Apr 1",
  },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof QuotaGraph>;
export default meta;
type Story = StoryObj<typeof meta>;
const says = (canvasElement: HTMLElement) => within(canvasElement).getByRole("figure");

export const Normal: Story = {
  parameters: { about: "The solid line is what's used, and the dotted one is where this pace ends." },
  play: async ({ canvasElement }) => {
    await expect(says(canvasElement)).toHaveTextContent("$3.00 of $10.00 used, $7.00 left");
    await expect(says(canvasElement)).not.toHaveTextContent("It starts over");
  },
};

export const PastTheLimitAtThisPace: Story = {
  args: { quota: quotaOf({ ...month, used: 6, now: day(16) }) },
  parameters: { about: "Half or more is used, and the dotted line crosses the limit before it starts over." },
  play: async ({ canvasElement }) => {
    await expect(says(canvasElement)).toHaveTextContent("At this pace it runs out around Mar 26. It starts over on Apr 1.");
  },
};

export const CloseToRunningOut: Story = {
  args: { quota: quotaOf({ ...month, used: 8.4, now: day(27) }) },
  parameters: { about: "From 80% on, whatever the pace is." },
  play: async ({ canvasElement }) => {
    await expect(says(canvasElement)).toHaveTextContent("Close to running out.");
  },
};

export const UsedUp: Story = { args: { quota: quotaOf({ ...month, used: 10, now: day(20) }) } };

/** With the moment of each one, the line goes up in steps. */
export const InSteps: Story = {
  args: { name: "Hints", quota: quotaOf({ ...month, limit: 12, used: 4, now: day(16) }), amount: String, steps: [3, 4, 9, 14].map((date, index) => ({ at: day(date), used: index + 1 })) },
  parameters: { about: "When you know when each one was, pass the steps. Without them the line is the average." },
};

export const NothingUsedYet: Story = { args: { quota: quotaOf({ ...month, used: 0, now: day(16) }) } };
