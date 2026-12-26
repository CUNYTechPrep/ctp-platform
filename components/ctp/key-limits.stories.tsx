import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { KeyLimits } from "@/components/ctp/key-limits";

const meta = {
  title: "CTP/KeyLimits",
  component: KeyLimits,
  args: {
    label: "Limits of a key",
    parts: [
      { name: "claude", used: 0.12, limit: 0.8, unit: "usd", period: "hour" },
      { name: "summarize", used: 1.3, limit: 1.5, unit: "usd", period: "month" },
      { name: "generate", used: 0.31, limit: null, unit: "usd", period: "month" },
    ],
  },
} satisfies Meta<typeof KeyLimits>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {
  parameters: { about: "Each part has what's used beside its limit. A part without one says so and has no bar." },
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole("listitem");
    await expect(items[1]).toHaveTextContent("$1.30 of $1.50 a month Close to the limit");
    await expect(items[2]).toHaveTextContent("$0.31 used this month, with no limit for the month");
  },
};
