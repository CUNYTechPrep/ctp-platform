import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ChatBubble } from "@/components/ctp/chat";

const meta = {
  title: "CTP/ChatBubble",
  component: ChatBubble,
  args: { from: "them", name: "Interviewer", children: <p>What happens to a report if they never look?</p> },
} satisfies Meta<typeof ChatBubble>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Theirs on the right, and the interviewer's on the left. */
export const Default: Story = {
  render: () => (
    <ol className="grid max-w-md gap-2" aria-label="Chat with the interviewer">
      <ChatBubble from="you" name="You"><p>Whoever runs the building. Can you put that in?</p></ChatBubble>
      <ChatBubble from="them" name="Interviewer"><p>What happens to a report if they never look?</p></ChatBubble>
    </ol>
  ),
  play: async ({ canvasElement }) => {
    // The side and the colour can't be heard, so each one has a name.
    const turns = within(canvasElement).getAllByRole("listitem");
    await expect(turns[0]).toHaveTextContent("You");
    await expect(turns[1]).toHaveTextContent("Interviewer");
  },
};
