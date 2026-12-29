import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { LineStop, RouteLine } from "@/components/ctp/route-line";

const meta = {
  title: "CTP/RouteLine",
  component: RouteLine,
  parameters: { layout: "padded" },
  args: {
    label: "A project",
    children: (
      <>
        <LineStop is="done">Pick a project. Done.</LineStop>
        <LineStop is="here">Build it. You&apos;re here.</LineStop>
        <LineStop is="ahead">Show it at demo night. Not started.</LineStop>
      </>
    ),
  },
} satisfies Meta<typeof RouteLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const stops = within(canvasElement).getAllByRole("listitem");
    await expect(stops.map((stop) => stop.getAttribute("aria-current"))).toEqual([null, "step", null]);
    await expect(stops.map((stop) => stop.querySelector('[data-slot="line-stop"]')!.getAttribute("data-is"))).toEqual(["done", "here", "ahead"]);
  },
};

export const OnAPhone: Story = { globals: { viewport: { value: "mobile1" } } };
