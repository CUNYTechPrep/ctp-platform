import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ChatBubble, ChatPanel, Suggests } from "@/components/ctp/chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const meta = {
  title: "CTP/ChatPanel",
  component: ChatPanel,
  args: {
    title: "AI chat",
    children: (
      <Suggests actions={<><Button size="sm">Add as an issue</Button><Button size="sm" variant="outline">Skip</Button></>}>
        <p>Someone reports a wrong place. Who fixes it?</p>
      </Suggests>
    ),
    footer: <Input aria-label="Answer, or ask a question" placeholder="Answer, or ask a question" />,
  },
} satisfies Meta<typeof ChatPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const panel = within(within(canvasElement).getByRole("complementary", { name: "AI chat" }));
    await expect(panel.getByRole("button", { name: "Add as an issue" })).toBeVisible();
  },
};

/** Turns, with who said each. */
export const Turns: Story = {
  render: () => (
    <ol className="grid max-w-md gap-2" aria-label="Chat with the interviewer">
      <ChatBubble from="you" name="You"><p>Whoever runs the building. Can you put that in?</p></ChatBubble>
      <ChatBubble from="them" name="Interviewer"><p>What happens to a report if they never look?</p></ChatBubble>
    </ol>
  ),
};
