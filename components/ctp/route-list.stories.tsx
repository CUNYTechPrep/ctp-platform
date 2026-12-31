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

/** A row with more in it has its stop next to the first line. */
export const LongRows: Story = {
  args: {
    children: ["You turned it in", "Not yet", "You sent it again"].map((title) => (
      <RouteStop key={title} done atTop>
        <div className="grid gap-2">
          <h2 className="font-semibold">{title}</h2>
          <p>I reviewed Ben&apos;s pull request. I caught that rooms closing at midnight showed as open, and Ben fixed it before we merged.</p>
        </div>
      </RouteStop>
    )),
  },
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole("listitem");
    for (const item of items) await expect(item.querySelector('[data-slot="route-stop"]')!.getBoundingClientRect().top - item.getBoundingClientRect().top).toBeLessThan(20);
    // The line ends at the last stop, and not under it.
    const { height } = getComputedStyle(items[2]!, "::before");
    await expect(parseFloat(height)).toBeLessThan(items[2]!.getBoundingClientRect().height / 2);
  },
};
