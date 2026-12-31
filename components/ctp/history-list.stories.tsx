import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { HistoryList, HistoryStep, NewWords } from "@/components/ctp/history-list";

const meta = {
  title: "CTP/HistoryList",
  component: HistoryList,
  args: {
    label: "What happened to this claim",
    children: (
      <>
        <HistoryStep when="Feb 19" title="You sent it"><p>I reviewed Ben&apos;s pull request.</p></HistoryStep>
        <HistoryStep when="Feb 22" title="Not accepted yet"><p>What did your review change? Link the comment.</p></HistoryStep>
        <HistoryStep when="Feb 23" title="You sent it again"><p>I reviewed Ben&apos;s pull request. <NewWords>I caught that rooms closing at midnight showed as open.</NewWords></p></HistoryStep>
        <HistoryStep when="Feb 24" title="Accepted as FE3" done><p>You caught it before it merged. That&apos;s what FE3 asks for.</p></HistoryStep>
      </>
    ),
  },
} satisfies Meta<typeof HistoryList>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const steps = within(within(canvasElement).getByRole("list", { name: "What happened to this claim" })).getAllByRole("listitem");
    await expect(steps).toHaveLength(4);
    await expect(steps[2]).toHaveTextContent("(new: I caught that rooms closing at midnight showed as open.)");
  },
};
