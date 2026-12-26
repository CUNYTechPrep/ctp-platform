import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { RouteList, RouteStop } from "@/components/ctp/route-list";

const meta = {
  title: "CTP/RouteList",
  component: RouteList,
  args: {
    children: (
      <>
        <RouteStop done>Pick a project. Done.</RouteStop>
        <RouteStop done>Meet your team. Done.</RouteStop>
        <RouteStop>Show it at demo night. Not started.</RouteStop>
      </>
    ),
  },
} satisfies Meta<typeof RouteList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole("listitem");
    const stops = items.map((item) => item.querySelector('[data-slot="route-stop"]')!);
    await expect(stops.map((stop) => stop.getAttribute("data-done"))).toEqual(["true", "true", "false"]);
    const color = (stop: Element) => getComputedStyle(stop).backgroundColor;
    await expect(color(stops[0]!)).toBe(getComputedStyle(stops[0]!).borderTopColor);
    await expect(color(stops[2]!)).not.toBe(color(stops[0]!));
    // The line starts at the first stop and ends at the last one, with no gap on the way.
    const line = items.map((item) => {
      const { top, bottom } = getComputedStyle(item, "::before");
      return { top: item.getBoundingClientRect().top + item.clientTop + parseFloat(top), bottom: item.getBoundingClientRect().top + item.clientTop + item.clientHeight - parseFloat(bottom) };
    });
    await expect(line[1]!.top - line[0]!.bottom).toBeLessThan(0.6);
    await expect(line[2]!.top - line[1]!.bottom).toBeLessThan(0.6);
  },
};

export const OneStop: Story = { args: { children: <RouteStop>Watch the talk. Not started.</RouteStop> } };
