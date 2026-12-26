import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ExcuseExample, GridExample, StatusList } from "@/components/docs/examples";

const meta = { title: "Docs/Examples", component: StatusList } satisfies Meta<typeof StatusList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Statuses: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Turned in late")).toBeVisible();
  },
};

/** The caption is what a screen reader gets, and says it's made up. */
export const StillExamples: Story = {
  render: () => (
    <>
      <GridExample />
      <ExcuseExample />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(/^Example with made-up data\./)).toHaveLength(2);
    await expect(canvas.getByText("I was sick this week.").closest("[inert]")).not.toBeNull();
  },
};
