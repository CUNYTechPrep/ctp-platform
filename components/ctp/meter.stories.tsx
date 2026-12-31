import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { Figure, Figures, Meter } from "@/components/ctp/meter";
import { TopBar } from "@/components/ctp/top-bar";

const meta = { title: "CTP/Meter", component: Meter, args: { name: "Homework in, Week 5", says: "32 of 38", part: 32 / 38 } } satisfies Meta<typeof Meter>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("32 of 38")).toBeVisible();
  },
};

/** Work that's finished is green. */
export const Finished: Story = { args: { name: "Night Owls", says: "3 of 4 features done", part: 0.75, is: "done" } };

/** The line is where it would be on pace. */
export const OnPace: Story = { args: { name: "3 of 15 points", says: "Sprint 2", part: 0.2, pace: { at: 0.357, says: "On pace would be about 5 by today" } } };

/** In the bar on top of a page, lined up with the chart under it. */
export const InTheBar: Story = {
  render: () => (
    <TopBar name="Night Owls, Sprint 2, until Fri, Mar 19" title="Someone new can find an open room and trust the map.">
      <Meter beside name="3 of 15 points" part={0.2} pace={{ at: 0.357, says: "On pace would be about 5 by today" }} />
    </TopBar>
  ),
};

/** Two or three numbers that belong together. */
export const Numbers: Story = {
  render: () => (
    <Figures>
      <Figure name="Used" value="$186" note="41.2M tokens in, 2.1M out" />
      <Figure name="Your limit" value="$300" note="This one holds" />
      <Figure name="CTP's limit" value="$400" note="The lower one holds" />
    </Figures>
  ),
};
