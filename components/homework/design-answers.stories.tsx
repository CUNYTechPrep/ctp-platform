import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { DesignAnswerEditor, DesignAnswerView } from "@/components/homework/design-answers";
import type { DesignAnswer } from "@/lib/homework/design-answers";

const onChange = fn<(answers: DesignAnswer[]) => void>();
const answer: DesignAnswer = {
  title: "The vet's cards",
  diagram: {
    nodes: [
      { id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name", "phone"] } },
      { id: "pets", position: { x: 260, y: 0 }, data: { label: "pets", kind: "table", columns: ["id", "name"] } },
    ],
    edges: [{ id: "pets-to-people", source: "pets", target: "people", label: "belongs to" }],
  },
  explanation: "A pet points at its person, so the number to call is one step away.",
};

const meta = {
  title: "Homework/DesignAnswer",
  component: DesignAnswerEditor,
  args: { initial: [], kinds: ["table"], onChange },
  beforeEach: () => {
    onChange.mockReset();
  },
} satisfies Meta<typeof DesignAnswerEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Title"), "Cards");
    await userEvent.type(canvas.getByLabelText("Name"), "pets");
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    // The drawing and the words are saved together, whichever changed last.
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject([{ title: "Cards", diagram: { nodes: [{ id: "pets" }] } }]));
  },
};

export const TwoDiagrams: Story = {
  args: { initial: [answer] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add another diagram" }));
    await expect(canvas.getByRole("region", { name: "Diagram 2" })).toBeInTheDocument();
    await expect(onChange.mock.lastCall![0]).toHaveLength(2);
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 2" }));
    await expect(onChange.mock.lastCall![0]).toEqual([answer]);
  },
};

export const ToRead: Story = {
  render: () => <DesignAnswerView answers={[answer]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("pets to people: belongs to")).toBeInTheDocument();
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));
  },
};
